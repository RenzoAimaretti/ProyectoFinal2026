import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/repositories/http_weather_repository.dart';
import 'package:mobile/data/services/weather_api_service.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/models/weather_reading.dart';
import 'package:mobile/domain/repositories/access_token_refresher.dart';
import 'package:mobile/domain/repositories/session_repository.dart';
import 'package:mobile/domain/repositories/weather_cache_repository.dart';

/// 10.8 — `HttpWeatherRepository`: token desde la sesión + persistencia local.
class _FakeSessionRepository implements SessionRepository {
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

  Session? session;

  @override
  Future<void> save(Session session) async => this.session = session;

  @override
  Future<Session?> current() async => session;

  @override
  Future<void> clear() async => session = null;
}

class _FakeRefresher implements AccessTokenRefresher {
  int calls = 0;
  Object? error;

  @override
  Future<String> refreshAccessToken() async {
    calls++;
    if (error != null) throw error!;
    return 'renewed';
  }
}

class _FakeWeatherCache implements WeatherCacheRepository {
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

String _body() => jsonEncode({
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

void main() {
  late _FakeSessionRepository sessions;
  late _FakeWeatherCache store;
  late _FakeRefresher refresher;

  setUp(() {
    sessions = _FakeSessionRepository();
    store = _FakeWeatherCache();
    refresher = _FakeRefresher();
  });

  HttpWeatherRepository makeRepository(MockClient client) =>
      HttpWeatherRepository(
        apiService: WeatherApiService(client: client, baseUrl: 'http://t.api'),
        cache: store,
        sessionRepository: sessions,
        tokenRefresher: refresher,
      );

  test('fetchForLot persiste la lectura en el cache local', () async {
    sessions.session = Session(
      userId: 'u-1',
      email: 'o@a.com',
      fullName: 'Op',
      role: 'operario',
      token: 'tok',
      lastAccessedAt: DateTime(2026, 1, 1),
    );

    final repository = makeRepository(
      MockClient((request) async => http.Response(_body(), 200)),
    );

    final reading = await repository.fetchForLot(lotId: 'lot-1');

    expect(reading.windSpeedKnots, 12.5);
    expect(store.saves, 1);
    expect(store.stored!.windSpeedKnots, 12.5);
  });

  test('lastReading lee del cache local sin llamar a la API', () async {
    store.stored = WeatherReading(
      temperatureC: 1,
      windSpeedKnots: 2,
      windDirectionDeg: 3,
      precipitationMm: 4,
      fetchedAt: DateTime(2026, 1, 1),
      stale: true,
      resolvedFrom: 'lot',
    );

    final repository = makeRepository(
      MockClient((request) async => fail('no debe llamar a la API')),
    );

    final reading = await repository.lastReading();

    expect(reading!.windSpeedKnots, 2);
  });

  test('sin sesión activa → SyncUnauthorizedException', () async {
    final repository = makeRepository(
      MockClient((request) async => http.Response(_body(), 200)),
    );

    expect(
      () => repository.fetchForLot(lotId: 'lot-1'),
      throwsA(isA<SyncUnauthorizedException>()),
    );
  });

  group('refresh on 401 (H31)', () {
    setUp(() {
      sessions.session = Session(
        userId: 'u-1',
        email: 'o@a.com',
        fullName: 'Op',
        role: 'operario',
        token: 'expired',
        lastAccessedAt: DateTime(2026, 1, 1),
      );
    });

    MockClient expiredThenOk(List<String> auths, String okBody) => MockClient((
      request,
    ) async {
      final auth = request.headers['Authorization']!;
      auths.add(auth);
      if (auth == 'Bearer expired') {
        return http.Response(jsonEncode({'message': 'Token inválido'}), 401);
      }
      return http.Response(okBody, 200);
    });

    test(
      'fetchForLot refreshes once and retries with the renewed token',
      () async {
        final auths = <String>[];
        final repository = makeRepository(expiredThenOk(auths, _body()));

        final reading = await repository.fetchForLot(lotId: 'lot-1');

        expect(reading.windSpeedKnots, 12.5);
        expect(refresher.calls, 1);
        expect(auths, ['Bearer expired', 'Bearer renewed']);
        expect(store.saves, 1);
      },
    );

    test(
      'fetchCurrent refreshes once and retries with the renewed token',
      () async {
        final auths = <String>[];
        final repository = makeRepository(expiredThenOk(auths, _body()));

        final reading = await repository.fetchCurrent(lat: -31.4, lon: -64.2);

        expect(reading.windSpeedKnots, 12.5);
        expect(refresher.calls, 1);
        expect(auths, ['Bearer expired', 'Bearer renewed']);
      },
    );

    test(
      'defaultLotId refreshes once and retries with the renewed token',
      () async {
        final auths = <String>[];
        final lots = jsonEncode([
          {'id': 'lot-9', 'coords': '-31.4,-64.2'},
        ]);
        final repository = makeRepository(expiredThenOk(auths, lots));

        final lotId = await repository.defaultLotId();

        expect(lotId, 'lot-9');
        expect(refresher.calls, 1);
        expect(auths, ['Bearer expired', 'Bearer renewed']);
      },
    );

    test('a second 401 is not retried again', () async {
      var requests = 0;
      final repository = makeRepository(
        MockClient((request) async {
          requests++;
          return http.Response(jsonEncode({'message': 'Token inválido'}), 401);
        }),
      );

      await expectLater(
        repository.fetchForLot(lotId: 'lot-1'),
        throwsA(isA<SyncUnauthorizedException>()),
      );
      expect(refresher.calls, 1);
      expect(requests, 2);
      expect(store.saves, 0);
    });

    test('a failed refresh surfaces its error and saves nothing', () async {
      refresher.error = const SyncPermanentException('Sesión expirada');
      final repository = makeRepository(expiredThenOk(<String>[], _body()));

      await expectLater(
        repository.fetchForLot(lotId: 'lot-1'),
        throwsA(isA<SyncPermanentException>()),
      );
      expect(store.saves, 0);
    });
  });
}
