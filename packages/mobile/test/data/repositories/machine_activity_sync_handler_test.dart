import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/drift_machine_activity_repository.dart';
import 'package:mobile/data/repositories/machine_activity_sync_handler.dart';
import 'package:mobile/data/services/app_database.dart' hide MachineActivity;
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/machine_activity.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/models/sync_queue_item.dart';
import 'package:mobile/domain/repositories/access_token_refresher.dart';
import 'package:mobile/domain/repositories/machine_activity_remote_repository.dart';
import 'package:mobile/domain/repositories/session_repository.dart';

import 'drift_test_helper.dart';

/// H20 — the MACHINE_ACTIVITY handler resolves the activity from drift and
/// pushes it with the session token; on 401 it refreshes once.
void main() {
  late AppDatabase db;
  late DriftMachineActivityRepository repository;

  setUp(() async {
    db = createTestDatabase();
    repository = DriftMachineActivityRepository(db);
    await db.customStatement(
      "INSERT INTO companies (id, name, cuit, active, created_at, updated_at) "
      "VALUES ('company-1', 'Eliggi', '30-1-1', 1, 0, 0)",
    );
    await db.into(db.machines).insert(MachinesCompanion.insert(
          id: Value('machine-1'),
          companyId: 'company-1',
          name: 'Tractor JD 7815',
          status: MachineStatus.ACTIVE.name,
        ));
  });

  tearDown(() => db.close());

  SyncQueueItem itemFor(String id) => SyncQueueItem(
        id: 'q-1',
        entity: 'MACHINE_ACTIVITY',
        entityId: id,
        operation: SyncOperation.CREATE,
        attempts: 0,
      );

  Future<void> seedFuel(String id, {String? operatorId = 'u1'}) =>
      repository.create(MachineActivity(
        id: id,
        operatorId: operatorId,
        machineId: 'machine-1',
        type: MachineActivityType.FUEL,
        date: DateTime.utc(2026, 3, 8, 9),
        liters: 120,
        receipt: 'A-0001',
        companyId: 'company-1',
        observations: 'Carga en el campo',
      ));

  MachineActivitySyncHandler handlerWith({
    required _FakeRemote remote,
    required _FakeSessions sessions,
    _FakeRefresher? refresher,
  }) =>
      MachineActivitySyncHandler(
        db: db,
        remoteRepository: remote,
        sessionRepository: sessions,
        tokenRefresher: refresher ?? _FakeRefresher(),
      );

  test('pushes the activity from drift with the session token', () async {
    await seedFuel('act-1');
    final remote = _FakeRemote();
    final refresher = _FakeRefresher();
    final handler = handlerWith(
      remote: remote,
      sessions: _FakeSessions()..seed('tok'),
      refresher: refresher,
    );

    await handler.handle(itemFor('act-1'));

    expect(remote.calls, hasLength(1));
    final call = remote.calls.single;
    expect(call.token, 'tok');
    expect(call.activity.id, 'act-1');
    expect(call.activity.operatorId, 'u1');
    expect(call.activity.machineId, 'machine-1');
    expect(call.activity.type, MachineActivityType.FUEL);
    expect(call.activity.date.isAtSameMomentAs(DateTime.utc(2026, 3, 8, 9)),
        isTrue);
    expect(call.activity.liters, 120);
    expect(call.activity.receipt, 'A-0001');
    expect(call.activity.observations, 'Carga en el campo');
    expect(refresher.calls, 0);
  });

  test('missing activity -> SyncPermanentException and nothing is pushed',
      () async {
    final remote = _FakeRemote();
    final handler = handlerWith(
      remote: remote,
      sessions: _FakeSessions()..seed('tok'),
    );

    await expectLater(
      handler.handle(itemFor('missing')),
      throwsA(isA<SyncPermanentException>().having(
        (e) => e.message,
        'message',
        'Actividad de maquinaria missing no encontrada',
      )),
    );
    expect(remote.calls, isEmpty);
  });

  test('no session -> SyncSessionUnavailableException and nothing is pushed',
      () async {
    await seedFuel('act-2');
    final remote = _FakeRemote();
    final handler = handlerWith(remote: remote, sessions: _FakeSessions());

    await expectLater(
      handler.handle(itemFor('act-2')),
      throwsA(isA<SyncSessionUnavailableException>().having(
        (e) => e.message,
        'message',
        'No hay sesión activa para sincronizar',
      )),
    );
    expect(remote.calls, isEmpty);
  });

  test('empty token -> SyncSessionUnavailableException', () async {
    await seedFuel('act-3');
    final remote = _FakeRemote();
    final handler = handlerWith(
      remote: remote,
      sessions: _FakeSessions()..seed(''),
    );

    await expectLater(
      handler.handle(itemFor('act-3')),
      throwsA(isA<SyncSessionUnavailableException>()),
    );
    expect(remote.calls, isEmpty);
  });

  test(
      'row of another user -> SyncPermanentException and nothing is pushed',
      () async {
    await seedFuel('act-other', operatorId: 'u2');
    final remote = _FakeRemote();
    final handler = handlerWith(
      remote: remote,
      sessions: _FakeSessions()..seed('tok'),
    );

    await expectLater(
      handler.handle(itemFor('act-other')),
      throwsA(isA<SyncPermanentException>().having(
        (e) => e.message,
        'message',
        'La actividad de maquinaria pertenece a otro usuario: no se envía con esta sesión',
      )),
    );
    expect(remote.calls, isEmpty);
  });

  test('row without operator -> SyncPermanentException and nothing is pushed',
      () async {
    await seedFuel('act-orphan', operatorId: null);
    final remote = _FakeRemote();
    final handler = handlerWith(
      remote: remote,
      sessions: _FakeSessions()..seed('tok'),
    );

    await expectLater(
      handler.handle(itemFor('act-orphan')),
      throwsA(isA<SyncPermanentException>().having(
        (e) => e.message,
        'message',
        'La actividad de maquinaria pertenece a otro usuario: no se envía con esta sesión',
      )),
    );
    expect(remote.calls, isEmpty);
  });

  test('401 -> refreshes the token once and retries with the new one',
      () async {
    await seedFuel('act-4');
    final remote = _FakeRemote()
      ..errors.add(const SyncUnauthorizedException('expired'));
    final refresher = _FakeRefresher();
    final handler = handlerWith(
      remote: remote,
      sessions: _FakeSessions()..seed('old-tok'),
      refresher: refresher,
    );

    await handler.handle(itemFor('act-4'));

    expect(refresher.calls, 1);
    expect(remote.calls.map((c) => c.token), ['old-tok', 'new-tok']);
  });

  test('401 twice -> SyncPermanentException after a single refresh', () async {
    await seedFuel('act-5');
    final remote = _FakeRemote()
      ..errors.addAll(const [
        SyncUnauthorizedException('expired'),
        SyncUnauthorizedException('still expired'),
      ]);
    final refresher = _FakeRefresher();
    final handler = handlerWith(
      remote: remote,
      sessions: _FakeSessions()..seed('old-tok'),
      refresher: refresher,
    );

    await expectLater(
      handler.handle(itemFor('act-5')),
      throwsA(isA<SyncPermanentException>().having(
        (e) => e.message,
        'message',
        'Sesión expirada: el token renovado fue rechazado',
      )),
    );
    expect(refresher.calls, 1);
    expect(remote.calls, hasLength(2));
  });

  test('retriable errors from the remote propagate unchanged', () async {
    await seedFuel('act-6');
    final remote = _FakeRemote()
      ..errors.add(const SyncRetriableException('down'));
    final refresher = _FakeRefresher();
    final handler = handlerWith(
      remote: remote,
      sessions: _FakeSessions()..seed('tok'),
      refresher: refresher,
    );

    await expectLater(
      handler.handle(itemFor('act-6')),
      throwsA(isA<SyncRetriableException>()),
    );
    expect(refresher.calls, 0);
  });
}

class _Call {
  _Call(this.activity, this.token);
  final MachineActivity activity;
  final String token;
}

class _FakeRemote implements MachineActivityRemoteRepository {
  final List<_Call> calls = [];
  final List<Exception> errors = [];

  @override
  Future<void> push(MachineActivity activity, {required String token}) async {
    calls.add(_Call(activity, token));
    if (errors.isNotEmpty) throw errors.removeAt(0);
  }
}

class _FakeRefresher implements AccessTokenRefresher {
  int calls = 0;

  @override
  Future<String> refreshAccessToken() async {
    calls++;
    return 'new-tok';
  }
}

class _FakeSessions implements SessionRepository {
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

  Session? _session;

  void seed(String token) {
    _session = Session(
      userId: 'u1',
      email: 'e@e.com',
      fullName: 'U',
      role: UserRole.operario,
      token: token,
      refreshToken: 'ref',
      lastAccessedAt: DateTime(2026, 1, 1),
    );
  }

  @override
  Future<Session?> current() async => _session;

  @override
  Future<void> save(Session session) async => _session = session;

  @override
  Future<void> clear() async => _session = null;
}
