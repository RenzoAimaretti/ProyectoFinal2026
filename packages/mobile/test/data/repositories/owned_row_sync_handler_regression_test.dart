import 'dart:convert';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/repositories/daily_report_sync_handler.dart';
import 'package:mobile/data/repositories/drift_daily_report_repository.dart';
import 'package:mobile/data/repositories/drift_machine_activity_repository.dart';
import 'package:mobile/data/repositories/drift_machine_usage_repository.dart';
import 'package:mobile/data/repositories/drift_reception_repository.dart';
import 'package:mobile/data/repositories/drift_session_repository.dart';
import 'package:mobile/data/services/secure_token_vault.dart';
import 'package:mobile/data/repositories/http_daily_report_repository.dart';
import 'package:mobile/data/repositories/http_machine_activity_repository.dart';
import 'package:mobile/data/repositories/http_machine_usage_repository.dart';
import 'package:mobile/data/repositories/http_reception_repository.dart';
import 'package:mobile/data/repositories/machine_activity_sync_handler.dart';
import 'package:mobile/data/repositories/machine_usage_sync_handler.dart';
import 'package:mobile/data/repositories/reception_sync_handler.dart';
import 'package:mobile/data/repositories/token_refresher.dart';
import 'package:mobile/data/services/app_database.dart' show AppDatabase;
import 'package:mobile/data/services/auth_api_service.dart';
import 'package:mobile/data/services/daily_report_api_service.dart';
import 'package:mobile/data/services/machine_activity_api_service.dart';
import 'package:mobile/data/services/machine_usage_api_service.dart';
import 'package:mobile/data/services/reception_api_service.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/daily_report.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/machine_activity.dart';
import 'package:mobile/domain/models/machine_usage.dart';
import 'package:mobile/domain/models/reception.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/models/sync_queue_item.dart';
import 'package:mobile/domain/services/sync_entity_handler.dart';

/// T35 (H48) regression — the four outbox handlers share one skeleton. Each
/// one runs through its real HTTP repository and API service against a
/// MockClient backend, with the real drift session repository and the real
/// TokenRefresher, so the outcomes, the wire requests and the session left
/// behind are pinned end to end (H56, H66).

typedef _Responder = Future<http.Response> Function(http.Request request);

_Responder _status(int code, [String body = '']) =>
    (_) async => http.Response(body, code);
_Responder _network() =>
    (_) async => throw http.ClientException('boom');
final _refreshOk = _status(
  200,
  jsonEncode({'accessToken': 'tok-1', 'refreshToken': 'ref-1'}),
);

class _Backend {
  final List<http.Request> requests = [];
  final List<_Responder> push = [];
  final List<_Responder> refresh = [];

  late final MockClient client = MockClient((request) async {
    requests.add(request);
    final queue = request.url.path == '/auth/refresh' ? refresh : push;
    if (queue.isEmpty) return http.Response('{}', 201);
    return queue.removeAt(0)(request);
  });

  List<String?> get pushTokens => requests
      .where((r) => r.url.path != '/auth/refresh')
      .map((r) => r.headers['Authorization'])
      .toList();
}

Session _session({String token = 'tok-0', String? refresh = 'ref-0'}) =>
    Session(
      userId: 'u1',
      email: 'e@e.com',
      fullName: 'U',
      role: UserRole.operario,
      token: token,
      refreshToken: refresh,
      companyId: 'firm-a',
      lastAccessedAt: DateTime.utc(2026, 1, 1),
    );

Future<void> _seedCatalog(AppDatabase db) async {
  for (final statement in [
    "INSERT INTO companies (id, name, cuit, active, created_at, updated_at) "
        "VALUES ('company-1', 'Eliggi', '30-1-1', 1, 0, 0)",
    "INSERT INTO labor_types (id, name, created_at, updated_at) "
        "VALUES ('labor-1', 'Siembra', 0, 0)",
    "INSERT INTO clients (id, name, active, created_at, updated_at) "
        "VALUES ('client-1', 'Cliente', 1, 0, 0)",
    "INSERT INTO farms (id, client_id, name, surface, created_at, updated_at) "
        "VALUES ('farm-1', 'client-1', 'Campo', 100, 0, 0)",
    "INSERT INTO lots (id, farm_id, name, area, active, created_at, updated_at) "
        "VALUES ('lot-1', 'farm-1', 'Lote', 50, 1, 0, 0)",
    "INSERT INTO machines (id, company_id, name, status, created_at, updated_at) "
        "VALUES ('machine-1', 'company-1', 'Tractor', 'ACTIVE', 0, 0)",
    "INSERT INTO tasks (id, lot_id, labor_type_id, status, created_at, updated_at) "
        "VALUES ('task-1', 'lot-1', 'labor-1', 'PENDING', 0, 0)",
    "INSERT INTO inputs (id, name, unit, created_at, updated_at) "
        "VALUES ('input-1', 'Glifosato', 'L', 0, 0)",
  ]) {
    await db.customStatement(statement);
  }
}

class _Entity {
  const _Entity({
    required this.name,
    required this.path,
    required this.notFound,
    required this.foreign,
    required this.seed,
    required this.build,
    this.operatorTable,
  });

  final String name;
  final String path;
  final String notFound;
  final String foreign;

  /// Table whose operator column is nullable, or null when it is required.
  final String? operatorTable;
  final Future<String> Function(AppDatabase db, String operatorId) seed;
  final SyncEntityHandler Function(
    AppDatabase db,
    http.Client client,
    DriftSessionRepository sessions,
    TokenRefresher refresher,
  )
  build;
}

final _entities = <_Entity>[
  _Entity(
    name: 'DAILY_REPORT',
    path: '/daily-reports',
    notFound: 'Parte diario missing-id no encontrado',
    foreign: 'El parte pertenece a otro usuario: no se envía con esta sesión',
    seed: (db, op) => DriftDailyReportRepository(db).create(
      DailyReport(
        operatorId: op,
        companyId: 'company-1',
        taskId: 'task-1',
        lotId: 'lot-1',
        laborTypeId: 'labor-1',
        date: DateTime(2026, 3, 15),
        hectares: 12.5,
        hours: 3,
        status: DailyReportStatus.PENDING_APPROVAL,
      ),
      const [DailyReportItem(inputId: 'input-1', quantity: 2.5, unit: 'L')],
    ),
    build: (db, client, sessions, refresher) => DailyReportSyncHandler(
      db: db,
      remoteRepository: HttpDailyReportRepository(
        apiService: DailyReportApiService(client: client, baseUrl: 'http://t'),
      ),
      sessionRepository: sessions,
      tokenRefresher: refresher,
    ),
  ),
  _Entity(
    name: 'MACHINE_USAGE',
    path: '/machine-usages',
    notFound: 'Uso de maquinaria missing-id no encontrado',
    foreign:
        'El uso de maquinaria pertenece a otro usuario: no se envía con '
        'esta sesión',
    seed: (db, op) async {
      await DriftMachineUsageRepository(db).create(
        MachineUsage(
          id: 'usage-1',
          machineId: 'machine-1',
          taskId: 'task-1',
          operatorId: op,
          usageHours: 2,
          hectares: 7.5,
          workDate: DateTime(2026, 3, 8),
          observations: 'Turno noche',
        ),
      );
      return 'usage-1';
    },
    build: (db, client, sessions, refresher) => MachineUsageSyncHandler(
      db: db,
      remoteRepository: HttpMachineUsageRepository(
        apiService: MachineUsageApiService(client: client, baseUrl: 'http://t'),
      ),
      sessionRepository: sessions,
      tokenRefresher: refresher,
    ),
  ),
  _Entity(
    name: 'RECEPTION',
    path: '/receptions',
    notFound: 'Recepción missing-id no encontrada',
    foreign:
        'La recepción pertenece a otro usuario: no se envía con esta sesión',
    operatorTable: 'receptions',
    seed: (db, op) => DriftReceptionRepository(db).create(
      Reception(
        id: 'rec-1',
        operatorId: op,
        clientId: 'client-1',
        date: DateTime.utc(2026, 6, 15, 10),
        status: ReceptionStatus.PENDING_VALIDATION,
      ),
      const [ReceptionItem(inputId: 'input-1', quantity: 100, unit: 'L')],
    ),
    build: (db, client, sessions, refresher) => ReceptionSyncHandler(
      db: db,
      remoteRepository: HttpReceptionRepository(
        apiService: ReceptionApiService(client: client, baseUrl: 'http://t'),
      ),
      sessionRepository: sessions,
      tokenRefresher: refresher,
    ),
  ),
  _Entity(
    name: 'MACHINE_ACTIVITY',
    path: '/machine-activities',
    notFound: 'Actividad de maquinaria missing-id no encontrada',
    foreign:
        'La actividad de maquinaria pertenece a otro usuario: no se envía '
        'con esta sesión',
    operatorTable: 'machine_activities',
    seed: (db, op) async {
      await DriftMachineActivityRepository(db).create(
        MachineActivity(
          id: 'act-1',
          operatorId: op,
          machineId: 'machine-1',
          type: MachineActivityType.FUEL,
          date: DateTime.utc(2026, 3, 8, 9),
          liters: 120,
          receipt: 'A-0001',
          companyId: 'company-1',
          observations: 'Carga',
        ),
      );
      return 'act-1';
    },
    build: (db, client, sessions, refresher) => MachineActivitySyncHandler(
      db: db,
      remoteRepository: HttpMachineActivityRepository(
        apiService: MachineActivityApiService(
          client: client,
          baseUrl: 'http://t',
        ),
      ),
      sessionRepository: sessions,
      tokenRefresher: refresher,
    ),
  ),
];

class _Run {
  _Run(this.error, this.session, this.backend);
  final Object? error;
  final Session? session;
  final _Backend backend;
}

void main() {
  for (final entity in _entities) {
    group(entity.name, () {
      Future<_Run> run({
        bool seed = true,
        String operatorId = 'u1',
        bool nullOperator = false,
        Session? stored,
        bool noSession = false,
        List<_Responder> push = const [],
        List<_Responder> refresh = const [],
        Future<void> Function(DriftSessionRepository sessions)? duringRefresh,
      }) async {
        final db = AppDatabase.forTesting(NativeDatabase.memory());
        addTearDown(db.close);
        await _seedCatalog(db);
        final sessions = DriftSessionRepository(db, tokenVault: InMemoryTokenVault());
        var id = 'missing-id';
        if (seed) id = await entity.seed(db, operatorId);
        if (nullOperator) {
          await db.customStatement(
            "UPDATE ${entity.operatorTable} SET operator_id = NULL "
            "WHERE id = '$id'",
          );
        }
        if (!noSession) await sessions.save(stored ?? _session());
        final backend = _Backend()
          ..push.addAll(push)
          ..refresh.addAll(refresh);
        if (duringRefresh != null) {
          backend.refresh.add((_) async {
            await duringRefresh(sessions);
            return _refreshOk(http.Request('POST', Uri()));
          });
        }
        final refresher = TokenRefresher(
          AuthApiService(client: backend.client, baseUrl: 'http://t'),
          sessions,
        );
        Object? error;
        try {
          await entity
              .build(db, backend.client, sessions, refresher)
              .handle(
                SyncQueueItem(
                  id: 'q-1',
                  entity: entity.name,
                  entityId: id,
                  operation: SyncOperation.CREATE,
                  attempts: 0,
                ),
              );
        } catch (e) {
          error = e;
        }
        return _Run(error, await sessions.current(), backend);
      }

      Matcher fails<T>(String message) => isA<T>().having(
        (e) => (e as DomainException).message,
        'message',
        message,
      );

      test('a missing row is permanent and sends nothing', () async {
        final r = await run(seed: false);
        expect(r.error, fails<SyncPermanentException>(entity.notFound));
        expect(r.backend.requests, isEmpty);
      });

      test('no session or an empty token keeps the row pending', () async {
        for (final r in [
          await run(noSession: true),
          await run(stored: _session(token: '')),
        ]) {
          expect(
            r.error,
            fails<SyncSessionUnavailableException>(
              'No hay sesión activa para sincronizar',
            ),
          );
          expect(r.backend.requests, isEmpty);
        }
      });

      test('a row of another user is permanent and sends nothing', () async {
        final r = await run(operatorId: 'u2');
        expect(r.error, fails<SyncPermanentException>(entity.foreign));
        expect(r.backend.requests, isEmpty);
      });

      if (entity.operatorTable != null) {
        test('a row with no operator is permanent and sends nothing', () async {
          final r = await run(nullOperator: true);
          expect(r.error, fails<SyncPermanentException>(entity.foreign));
          expect(r.backend.requests, isEmpty);
        });
      }

      test('success pushes once with the session token', () async {
        final r = await run();
        expect(r.error, isNull);
        expect(r.backend.requests.single.url.path, entity.path);
        expect(r.backend.pushTokens, ['Bearer tok-0']);
      });

      test('401 refreshes once, retries with the new token and keeps the '
          'firm', () async {
        final r = await run(push: [_status(401)], refresh: [_refreshOk]);
        expect(r.error, isNull);
        expect(r.backend.pushTokens, ['Bearer tok-0', 'Bearer tok-1']);
        expect(jsonDecode(r.backend.requests[1].body), {
          'refreshToken': 'ref-0',
        });
        expect(r.backend.requests[2].body, r.backend.requests[0].body);
        expect(r.session?.token, 'tok-1');
        expect(r.session?.refreshToken, 'ref-1');
        expect(r.session?.companyId, 'firm-a');
      });

      test('a rejected refresh clears the session and is permanent', () async {
        final r = await run(
          push: [_status(401)],
          refresh: [_status(401, '{"message":"bad"}')],
        );
        expect(
          r.error,
          fails<SyncPermanentException>('Sesión expirada: refresh inválido'),
        );
        expect(r.session, isNull);
        expect(r.backend.pushTokens, ['Bearer tok-0']);
      });

      test('a refresh outage keeps the session and is retriable', () async {
        final down = await run(
          push: [_status(401)],
          refresh: [_status(503, '<html>')],
        );
        expect(
          down.error,
          fails<SyncRetriableException>('Error al renovar token'),
        );
        expect(down.session?.token, 'tok-0');

        final offline = await run(push: [_status(401)], refresh: [_network()]);
        expect(
          offline.error,
          fails<SyncRetriableException>(
            'No se pudo conectar con el servidor. Verifique su conexión.',
          ),
        );
        expect(offline.session?.token, 'tok-0');
      });

      test('no refresh token clears the session and is permanent', () async {
        final r = await run(
          stored: _session(refresh: null),
          push: [_status(401)],
        );
        expect(
          r.error,
          fails<SyncPermanentException>(
            'Sesión expirada: no hay refresh token disponible',
          ),
        );
        expect(r.session, isNull);
      });

      test(
        '401 with the refreshed token is permanent, no third push',
        () async {
          final r = await run(
            push: [_status(401), _status(401)],
            refresh: [_refreshOk],
          );
          expect(
            r.error,
            fails<SyncPermanentException>(
              'Sesión expirada: el token renovado fue rechazado',
            ),
          );
          expect(r.backend.pushTokens, ['Bearer tok-0', 'Bearer tok-1']);
        },
      );

      test('H56: a logout during the refresh is respected', () async {
        final r = await run(
          push: [_status(401)],
          duringRefresh: (sessions) => sessions.clear(),
        );
        expect(
          r.error,
          fails<SyncSessionUnavailableException>(
            'Sesión cerrada durante la renovación del token',
          ),
        );
        expect(r.session, isNull);
        expect(r.backend.pushTokens, ['Bearer tok-0']);
      });

      test('H56: a new login during the refresh is not overwritten', () async {
        final r = await run(
          push: [_status(401)],
          duringRefresh: (sessions) =>
              sessions.save(_session(token: 'other', refresh: 'ref-other')),
        );
        expect(r.error, isA<SyncSessionUnavailableException>());
        expect(r.session?.token, 'other');
        expect(r.session?.refreshToken, 'ref-other');
        expect(r.backend.pushTokens, ['Bearer tok-0']);
      });

      test('H66: a firm change during the refresh is kept', () async {
        final r = await run(
          push: [_status(401)],
          duringRefresh: (sessions) => sessions.replaceIfCurrent(
            (stored) => stored.copyWith(companyId: 'firm-b'),
            userId: 'u1',
            refreshToken: 'ref-0',
          ),
        );
        expect(r.error, isNull);
        expect(r.session?.companyId, 'firm-b');
        expect(r.session?.token, 'tok-1');
      });

      test('push status mapping', () async {
        final expected = <int, Type>{
          400: SyncPermanentException,
          403: SyncPermanentException,
          404: SyncPermanentException,
          408: SyncRetriableException,
          409: SyncPermanentException,
          422: SyncPermanentException,
          429: SyncRetriableException,
          500: SyncRetriableException,
          502: SyncRetriableException,
          503: SyncRetriableException,
        };
        for (final MapEntry(key: code, value: type) in expected.entries) {
          final json = await run(
            push: [_status(code, '{"message":"m $code"}')],
          );
          expect(json.error.runtimeType, type, reason: 'status $code');
          expect((json.error! as DomainException).message, 'm $code');
          final html = await run(push: [_status(code, '<html>x</html>')]);
          expect(html.error.runtimeType, type, reason: 'status $code html');
          expect(
            (html.error! as DomainException).message,
            'Error del servidor ($code)',
          );
        }
        final offline = await run(push: [_network()]);
        expect(
          offline.error,
          fails<SyncRetriableException>(
            'No se pudo conectar con el servidor. Verifique su conexión.',
          ),
        );
      });
    });
  }

  group('wire payloads', () {
    Future<Map<String, dynamic>> bodyOf(
      _Entity entity, {
      Future<String> Function(AppDatabase db)? seed,
    }) async {
      final db = AppDatabase.forTesting(NativeDatabase.memory());
      addTearDown(db.close);
      await _seedCatalog(db);
      final sessions = DriftSessionRepository(db, tokenVault: InMemoryTokenVault());
      await sessions.save(_session());
      final id = await (seed ?? (d) => entity.seed(d, 'u1'))(db);
      final backend = _Backend();
      await entity
          .build(
            db,
            backend.client,
            sessions,
            TokenRefresher(AuthApiService(client: backend.client), sessions),
          )
          .handle(
            SyncQueueItem(
              id: 'q',
              entity: entity.name,
              entityId: id,
              operation: SyncOperation.CREATE,
              attempts: 0,
            ),
          );
      return jsonDecode(backend.requests.single.body) as Map<String, dynamic>;
    }

    test('H68: the daily report date is a UTC instant', () async {
      final body = await bodyOf(_entities[0]);
      expect(body['date'], DateTime(2026, 3, 15).toUtc().toIso8601String());
      expect(body['date'], endsWith('Z'));
      expect(body['items'], [
        {'inputId': 'input-1', 'quantity': 2.5, 'unit': 'L'},
      ]);
      expect(body.keys.toSet(), {
        'id',
        'taskId',
        'date',
        'hectares',
        'hours',
        'items',
      });
    });

    test('H47: machine usage sends YYYY-MM-DD and every field', () async {
      expect(await bodyOf(_entities[1]), {
        'id': 'usage-1',
        'machineId': 'machine-1',
        'taskId': 'task-1',
        'operatorId': 'u1',
        'usageHours': 2.0,
        'hectares': 7.5,
        'workDate': '2026-03-08',
        'observations': 'Turno noche',
      });
    });

    test('H47: machine usage omits null optionals', () async {
      final body = await bodyOf(
        _entities[1],
        seed: (db) async {
          await DriftMachineUsageRepository(db).create(
            MachineUsage(
              id: 'usage-2',
              machineId: 'machine-1',
              taskId: 'task-1',
              operatorId: 'u1',
              workDate: DateTime.utc(2026, 12, 31),
            ),
          );
          return 'usage-2';
        },
      );
      expect(body, {
        'id': 'usage-2',
        'machineId': 'machine-1',
        'taskId': 'task-1',
        'operatorId': 'u1',
        'workDate': '2026-12-31',
      });
    });

    test('reception and machine activity payloads', () async {
      expect(await bodyOf(_entities[2]), {
        'id': 'rec-1',
        'clientId': 'client-1',
        'date': '2026-06-15T10:00:00.000Z',
        'items': [
          {'inputId': 'input-1', 'quantity': 100.0},
        ],
      });
      expect(await bodyOf(_entities[3]), {
        'id': 'act-1',
        'machineId': 'machine-1',
        'type': 'COMBUSTIBLE',
        'date': '2026-03-08T09:00:00.000Z',
        'liters': 120.0,
        'receipt': 'A-0001',
        'observations': 'Carga',
      });
    });
  });
}
