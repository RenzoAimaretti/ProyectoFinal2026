import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/app/home/weather_view_model.dart';
import 'package:mobile/data/repositories/drift_daily_report_repository.dart';
import 'package:mobile/data/repositories/drift_sync_queue_repository.dart';
import 'package:mobile/data/repositories/http_weather_repository.dart';
import 'package:mobile/data/sync/daily_report_sync_handler.dart';
import 'package:mobile/data/sync/sync_queue_writer.dart';
import 'package:mobile/data/sync/token_refresher.dart';
import 'package:mobile/data/services/app_database.dart'
    hide DailyReport, DailyReportItem;
import 'package:mobile/data/services/auth_api_service.dart';
import 'package:mobile/data/services/weather_api_service.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/daily_report.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/field_catalog.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/models/weather_reading.dart';
import 'package:mobile/domain/repositories/daily_report_remote_repository.dart';
import 'package:mobile/domain/repositories/field_catalog_remote_repository.dart';
import 'package:mobile/domain/repositories/field_catalog_repository.dart';
import 'package:mobile/domain/repositories/session_repository.dart';
import 'package:mobile/domain/repositories/weather_cache_repository.dart';
import 'package:mobile/domain/services/sync_delayer.dart';
import 'package:mobile/domain/services/sync_engine.dart';
import 'package:mobile/domain/usecases/get_weather_usecase.dart';
import 'package:mobile/domain/usecases/refresh_field_catalog_usecase.dart';

import '../repositories/drift_test_helper.dart';

/// H31/H37/H61: one shared [TokenRefresher] against a server that rotates and
/// revokes refresh tokens, like `refresh-tokens.use-case.ts`.
void main() {
  Session session({String refresh = 'ref-0'}) => Session(
    userId: 'u1',
    email: 'e@e.com',
    fullName: 'U',
    role: UserRole.operario,
    token: 'expired',
    refreshToken: refresh,
    lastAccessedAt: DateTime(2026, 1, 1),
  );

  /// Rotating auth server: each refresh token works once; a reused one gets
  /// 401. [gate] holds the first successful answer until it completes.
  MockClient rotatingServer(List<String> received, {Completer<void>? gate}) {
    var issued = 0;
    return MockClient((request) async {
      expect(request.url.path, '/auth/refresh');
      final sent =
          (jsonDecode(request.body) as Map<String, dynamic>)['refreshToken']
              as String;
      if (received.contains(sent)) {
        received.add(sent);
        return http.Response(jsonEncode({'message': 'revoked'}), 401);
      }
      received.add(sent);
      if (gate != null) await gate.future;
      issued++;
      return http.Response(
        jsonEncode({
          'accessToken': 'access-$issued',
          'refreshToken': 'ref-$issued',
        }),
        200,
      );
    });
  }

  group('shared refresher across callers', () {
    late AppDatabase db;

    setUp(() async {
      db = createTestDatabase();
      await db
          .into(db.companies)
          .insert(
            CompaniesCompanion.insert(
              id: Value('company-1'),
              name: 'F',
              cuit: '30-12345678-9',
            ),
          );
      await db
          .into(db.clients)
          .insert(ClientsCompanion.insert(id: Value('client-1'), name: 'C'));
      await db
          .into(db.farms)
          .insert(
            FarmsCompanion.insert(
              id: Value('farm-1'),
              clientId: 'client-1',
              name: 'F',
              surface: 1,
            ),
          );
      await db
          .into(db.lots)
          .insert(
            LotsCompanion.insert(
              id: Value('lot-1'),
              farmId: 'farm-1',
              name: 'L',
              area: 1,
            ),
          );
      await db
          .into(db.laborTypes)
          .insert(LaborTypesCompanion.insert(id: Value('labor-1'), name: 'S'));
      await db
          .into(db.tasks)
          .insert(
            TasksCompanion.insert(
              id: Value('task-1'),
              lotId: 'lot-1',
              laborTypeId: 'labor-1',
              status: 'PENDING',
            ),
          );
    });
    tearDown(() => db.close());

    test(
      'catalog, a sync handler and weather racing on 401 make one '
      '/auth/refresh, all retry with the renewed token, session kept',
      () async {
        await DriftDailyReportRepository(db).create(
          DailyReport(
            operatorId: 'u1',
            companyId: 'company-1',
            taskId: 'task-1',
            lotId: 'lot-1',
            laborTypeId: 'labor-1',
            date: DateTime(2026, 6, 1),
            hectares: 1,
            hours: 1,
            status: DailyReportStatus.pendingApproval,
          ),
          const [],
        );
        final sessions = _Sessions()..s = session();
        final received = <String>[];
        final gate = Completer<void>();
        final refresher = TokenRefresher(
          AuthApiService(
            client: rotatingServer(received, gate: gate),
            baseUrl: 'http://t',
          ),
          sessions,
        );

        final unauthorized = <String>[];
        final catalogTokens = <String>[];
        final catalog = RefreshFieldCatalogUseCase(
          remoteRepository: _CatalogRemote((token) async {
            catalogTokens.add(token);
            if (token == 'expired') {
              unauthorized.add('catalog');
              throw const SyncUnauthorizedException('401');
            }
            return _emptyCatalog;
          }),
          repository: _CatalogRepository(),
          sessionRepository: sessions,
          tokenRefresher: refresher,
        );
        final pushTokens = <String>[];
        final engine = SyncEngine(
          queue: DriftSyncQueueRepository(db),
          handlers: {
            SyncEntity.dailyReport: DailyReportSyncHandler(
              db: db,
              remoteRepository: _Remote((token) async {
                pushTokens.add(token);
                if (token == 'expired') {
                  unauthorized.add('sync');
                  throw const SyncUnauthorizedException('401');
                }
              }),
              sessionRepository: sessions,
              tokenRefresher: refresher,
            ),
          },
          delayer: _Delayer(),
        );
        final weatherAuths = <String>[];
        final weather = HttpWeatherRepository(
          apiService: WeatherApiService(
            client: MockClient((request) async {
              final auth = request.headers['Authorization']!;
              weatherAuths.add(auth);
              if (auth == 'Bearer expired') {
                unauthorized.add('weather');
                return http.Response(jsonEncode({'message': 'x'}), 401);
              }
              return http.Response(_weatherBody(), 200);
            }),
            baseUrl: 'http://t',
          ),
          cache: _WeatherCache(),
          sessionRepository: sessions,
          tokenRefresher: refresher,
        );

        final all = Future.wait<Object?>([
          catalog.execute(),
          engine.runCycle(),
          weather.fetchForLot(lotId: 'lot-1'),
        ]);
        // Hold the only refresh until all three callers got their 401.
        final deadline = DateTime.now().add(const Duration(seconds: 10));
        while (unauthorized.length < 3 && DateTime.now().isBefore(deadline)) {
          await Future<void>.delayed(const Duration(milliseconds: 5));
        }
        await Future<void>.delayed(const Duration(milliseconds: 50));
        expect(unauthorized.toSet(), {'catalog', 'sync', 'weather'});
        gate.complete();
        await all;

        expect(received, ['ref-0']);
        expect(catalogTokens, ['expired', 'access-1']);
        expect(pushTokens, ['expired', 'access-1']);
        expect(weatherAuths, ['Bearer expired', 'Bearer access-1']);
        expect(sessions.clears, 0);
        expect(sessions.s!.token, 'access-1');
        expect(sessions.s!.refreshToken, 'ref-1');
        final rows = await db.select(db.syncQueue).get();
        expect(rows.where((r) => r.status == 'FAILED'), isEmpty);
        expect(rows.where((r) => r.status == 'PENDING'), isEmpty);
      },
    );
  });

  group('in-flight slot after failures', () {
    test('4xx: concurrent waiters get the same SyncPermanentException, one '
        'request, one clear; a later call starts a new refresh', () async {
      final sessions = _Sessions()..s = session();
      final received = <String>[];
      var answer401 = true;
      final gate = Completer<void>();
      final sut = TokenRefresher(
        AuthApiService(
          client: MockClient((request) async {
            received.add(
              (jsonDecode(request.body) as Map<String, dynamic>)['refreshToken']
                  as String,
            );
            await gate.future;
            if (answer401) {
              return http.Response(jsonEncode({'message': 'revoked'}), 401);
            }
            return http.Response(
              jsonEncode({'accessToken': 'a-2', 'refreshToken': 'r-2'}),
              200,
            );
          }),
          baseUrl: 'http://t',
        ),
        sessions,
      );

      final calls = [
        sut.refreshAccessToken(),
        sut.refreshAccessToken(),
        sut.refreshAccessToken(),
      ];
      gate.complete();
      final errors = <Object>[];
      for (final call in calls) {
        try {
          await call;
        } catch (e) {
          errors.add(e);
        }
      }

      expect(errors, hasLength(3));
      expect(errors.every((e) => e is SyncPermanentException), isTrue);
      expect(identical(errors[0], errors[1]), isTrue);
      expect(identical(errors[1], errors[2]), isTrue);
      expect(received, ['ref-0']);
      expect(sessions.clears, 1);
      expect(sessions.s, isNull);

      // The operator logs back in: the next refresh is a new request that
      // reads the new session.
      sessions.s = session(refresh: 'ref-login');
      answer401 = false;
      expect(await sut.refreshAccessToken(), 'a-2');
      expect(received, ['ref-0', 'ref-login']);
    });

    for (final failure in <String, MockClientHandler>{
      'network': (_) async => throw const SocketException('down'),
      '5xx': (_) async => http.Response('<html>502</html>', 502),
    }.entries) {
      test('${failure.key}: concurrent waiters get the same '
          'SyncRetriableException, session kept; a later call starts a new '
          'refresh with the stored token', () async {
        final sessions = _Sessions()..s = session();
        final received = <String>[];
        var fail = true;
        final sut = TokenRefresher(
          AuthApiService(
            client: MockClient((request) async {
              received.add(
                (jsonDecode(request.body)
                        as Map<String, dynamic>)['refreshToken']
                    as String,
              );
              if (fail) return failure.value(request);
              return http.Response(
                jsonEncode({'accessToken': 'a-1', 'refreshToken': 'r-1'}),
                200,
              );
            }),
            baseUrl: 'http://t',
          ),
          sessions,
        );

        final calls = [sut.refreshAccessToken(), sut.refreshAccessToken()];
        final errors = <Object>[];
        for (final call in calls) {
          try {
            await call;
          } catch (e) {
            errors.add(e);
          }
        }
        expect(errors, hasLength(2));
        expect(errors.first, isA<SyncRetriableException>());
        expect(identical(errors.first, errors.last), isTrue);
        expect(received, ['ref-0']);
        expect(sessions.clears, 0);
        expect(sessions.s!.refreshToken, 'ref-0');

        fail = false;
        expect(await sut.refreshAccessToken(), 'a-1');
        expect(received, ['ref-0', 'ref-0']);
        expect(sessions.s!.refreshToken, 'r-1');
      });
    }

    test('no refresh token: concurrent waiters share one clear; the slot is '
        'cleared for the next session', () async {
      final sessions = _Sessions()..s = session(refresh: '');
      final received = <String>[];
      final sut = TokenRefresher(
        AuthApiService(client: rotatingServer(received), baseUrl: 'http://t'),
        sessions,
      );

      final calls = [sut.refreshAccessToken(), sut.refreshAccessToken()];
      for (final call in calls) {
        await expectLater(call, throwsA(isA<SyncPermanentException>()));
      }
      expect(sessions.clears, 1);
      expect(received, isEmpty);

      sessions.s = session(refresh: 'ref-0');
      expect(await sut.refreshAccessToken(), 'access-1');
      expect(received, ['ref-0']);
    });

    test('a failed refresh leaks no uncaught async error', () async {
      final uncaught = <Object>[];
      await runZonedGuarded(() async {
        final sessions = _Sessions()..s = session();
        final sut = TokenRefresher(
          AuthApiService(
            client: MockClient(
              (_) async => http.Response(jsonEncode({'message': 'x'}), 401),
            ),
            baseUrl: 'http://t',
          ),
          sessions,
        );
        final a = sut.refreshAccessToken();
        final b = sut.refreshAccessToken();
        await expectLater(a, throwsA(isA<SyncPermanentException>()));
        await expectLater(b, throwsA(isA<SyncPermanentException>()));
        await Future<void>.delayed(const Duration(milliseconds: 20));
      }, (error, _) => uncaught.add(error));
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(uncaught, isEmpty);
    });
  });

  group('weather with the real refresher', () {
    HttpWeatherRepository weatherRepo(
      _Sessions sessions,
      MockClient auth,
      List<String> weatherAuths,
      _WeatherCache store,
    ) => HttpWeatherRepository(
      apiService: WeatherApiService(
        client: MockClient((request) async {
          final value = request.headers['Authorization']!;
          weatherAuths.add(value);
          if (value == 'Bearer expired') {
            return http.Response(jsonEncode({'message': 'x'}), 401);
          }
          return http.Response(_weatherBody(), 200);
        }),
        baseUrl: 'http://t',
      ),
      cache: store,
      sessionRepository: sessions,
      tokenRefresher: TokenRefresher(
        AuthApiService(client: auth, baseUrl: 'http://t'),
        sessions,
      ),
    );

    test('refresh 5xx propagates SyncRetriableException, session kept, '
        'no retry of the weather call', () async {
      final sessions = _Sessions()..s = session();
      final auths = <String>[];
      final store = _WeatherCache();
      final repo = weatherRepo(
        sessions,
        MockClient((_) async => http.Response('<html>503</html>', 503)),
        auths,
        store,
      );

      await expectLater(
        repo.fetchForLot(lotId: 'lot-1'),
        throwsA(isA<SyncRetriableException>()),
      );
      expect(auths, ['Bearer expired']);
      expect(sessions.clears, 0);
      expect(store.saves, 0);
    });

    test('rejected refresh: the card keeps the cached reading and shows the '
        'refresher message', () async {
      final sessions = _Sessions()..s = session();
      final store = _WeatherCache()
        ..stored = WeatherReading(
          temperatureC: 10,
          windSpeedKnots: 3,
          windDirectionDeg: 90,
          precipitationMm: 0,
          fetchedAt: DateTime(2026, 10, 1),
          stale: false,
          resolvedFrom: 'lot',
        );
      final cached = store.stored;
      final repo = weatherRepo(
        sessions,
        MockClient(
          (_) async => http.Response(jsonEncode({'message': 'x'}), 401),
        ),
        <String>[],
        store,
      );
      final vm = WeatherViewModel(
        GetWeatherUseCase(repo),
        resolveLocation: () async => const WeatherLocation(lotId: 'lot-1'),
      );

      await vm.load();

      expect(vm.errorMessage, 'Sesión expirada: refresh inválido');
      expect(identical(vm.reading, cached), isTrue);
      expect(sessions.clears, 1);
    });
  });
}

const _emptyCatalog = FieldCatalog(
  companies: [],
  clients: [],
  farms: [],
  lots: [],
  laborTypes: [],
  machines: [],
  tasks: [],
  inputs: [],
);

String _weatherBody() => jsonEncode({
  'location': {'resolvedFrom': 'lot'},
  'current': {
    'temperatureC': 18.4,
    'windSpeedKnots': 12.5,
    'windDirectionDeg': 156,
    'precipitationMm': 0.1,
  },
  'daily': const [],
  'stale': false,
  'fetchedAt': '2026-10-15T15:00:00.000Z',
});

class _Sessions implements SessionRepository {
  @override
  Future<bool> clearIfCurrent({
    required String userId,
    required String? refreshToken,
  }) async {
    final stored = await current();
    if (stored == null ||
        stored.userId != userId ||
        stored.refreshToken != refreshToken) {
      return false;
    }
    await clear();
    return true;
  }

  @override
  Future<Session?> replaceIfCurrent(
    Session Function(Session stored) update, {
    required String userId,
    required String? refreshToken,
  }) async {
    final stored = await current();
    if (stored == null ||
        stored.userId != userId ||
        stored.refreshToken != refreshToken) {
      return null;
    }
    final updated = update(stored);
    await save(updated);
    return updated;
  }

  Session? s;
  int clears = 0;

  @override
  Future<Session?> current() async => s;

  @override
  Future<void> save(Session session) async => s = session;

  @override
  Future<void> clear() async {
    clears++;
    s = null;
  }
}

class _CatalogRemote implements FieldCatalogRemoteRepository {
  _CatalogRemote(this.respond);
  final Future<FieldCatalog> Function(String token) respond;

  @override
  Future<FieldCatalog> fetch({required String token}) => respond(token);
}

class _CatalogRepository implements FieldCatalogRepository {
  @override
  Future<void> replaceWith(FieldCatalog catalog) async {}
}

class _Remote implements DailyReportRemoteRepository {
  _Remote(this.respond);
  final Future<void> Function(String token) respond;

  @override
  Future<void> push(
    DailyReport r,
    List<DailyReportItem> i, {
    required String token,
  }) => respond(token);
}

class _Delayer implements SyncDelayer {
  @override
  Future<void> delay(Duration d) async {}
}

class _WeatherCache implements WeatherCacheRepository {
  WeatherReading? stored;
  int saves = 0;

  @override
  Future<WeatherReading?> read() async => stored;

  @override
  Future<void> save(WeatherReading reading) async {
    stored = reading;
    saves++;
  }
}
