import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/drift_reception_repository.dart';
import 'package:mobile/data/sync/reception_sync_handler.dart';
import 'package:mobile/data/services/app_database.dart'
    hide Reception, ReceptionItem;
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/reception.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/models/sync_queue_item.dart';
import 'package:mobile/domain/repositories/access_token_refresher.dart';
import 'package:mobile/domain/repositories/reception_remote_repository.dart';
import 'package:mobile/domain/repositories/session_repository.dart';

import '../repositories/drift_test_helper.dart';

/// H20 — the RECEPTION handler resolves the reception and its items from drift
/// and pushes them with the session token; on 401 it refreshes once.
void main() {
  late AppDatabase db;
  late DriftReceptionRepository repository;

  setUp(() async {
    db = createTestDatabase();
    repository = DriftReceptionRepository(db);
    await db.into(db.clients).insert(ClientsCompanion.insert(
          id: Value('client-1'),
          name: 'Cliente Test',
        ));
    await db.into(db.inputs).insert(InputsCompanion.insert(
          id: Value('input-1'),
          name: 'Glifosato',
          unit: 'L',
        ));
    await db.into(db.inputs).insert(InputsCompanion.insert(
          id: Value('input-2'),
          name: 'Urea',
          unit: 'kg',
        ));
  });

  tearDown(() => db.close());

  SyncQueueItem itemFor(String id) => SyncQueueItem(
        id: 'q-1',
        entity: 'RECEPTION',
        entityId: id,
        operation: SyncOperation.create,
        attempts: 0,
      );

  Future<void> seedReception(String id, {String? operatorId = 'u1'}) =>
      repository.create(
        Reception(
          id: id,
          operatorId: operatorId,
          clientId: 'client-1',
          date: DateTime.utc(2026, 6, 15, 10),
          status: ReceptionStatus.pendingValidation,
        ),
        const [
          ReceptionItem(inputId: 'input-1', quantity: 100, unit: 'L'),
          ReceptionItem(inputId: 'input-2', quantity: 25.5, unit: 'kg'),
        ],
      );

  ReceptionSyncHandler handlerWith({
    required _FakeRemote remote,
    required _FakeSessions sessions,
    _FakeRefresher? refresher,
  }) =>
      ReceptionSyncHandler(
        db: db,
        remoteRepository: remote,
        sessionRepository: sessions,
        tokenRefresher: refresher ?? _FakeRefresher(),
      );

  test('pushes the reception and its items with the session token', () async {
    await seedReception('rec-1');
    final remote = _FakeRemote();
    final refresher = _FakeRefresher();
    final handler = handlerWith(
      remote: remote,
      sessions: _FakeSessions()..seed('tok'),
      refresher: refresher,
    );

    await handler.handle(itemFor('rec-1'));

    expect(remote.calls, hasLength(1));
    final call = remote.calls.single;
    expect(call.token, 'tok');
    expect(call.reception.id, 'rec-1');
    expect(call.reception.operatorId, 'u1');
    expect(call.reception.clientId, 'client-1');
    expect(call.reception.date.isAtSameMomentAs(DateTime.utc(2026, 6, 15, 10)),
        isTrue);
    expect(call.items, hasLength(2));
    expect(
      call.items.map((i) => (i.inputId, i.quantity, i.unit)).toSet(),
      {('input-1', 100.0, 'L'), ('input-2', 25.5, 'kg')},
    );
    expect(refresher.calls, 0);
  });

  test('missing reception -> SyncPermanentException and nothing is pushed',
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
        'Recepción missing no encontrada',
      )),
    );
    expect(remote.calls, isEmpty);
  });

  test('no session -> SyncSessionUnavailableException and nothing is pushed',
      () async {
    await seedReception('rec-2');
    final remote = _FakeRemote();
    final handler = handlerWith(remote: remote, sessions: _FakeSessions());

    await expectLater(
      handler.handle(itemFor('rec-2')),
      throwsA(isA<SyncSessionUnavailableException>().having(
        (e) => e.message,
        'message',
        'No hay sesión activa para sincronizar',
      )),
    );
    expect(remote.calls, isEmpty);
  });

  test('empty token -> SyncSessionUnavailableException', () async {
    await seedReception('rec-3');
    final remote = _FakeRemote();
    final handler = handlerWith(
      remote: remote,
      sessions: _FakeSessions()..seed(''),
    );

    await expectLater(
      handler.handle(itemFor('rec-3')),
      throwsA(isA<SyncSessionUnavailableException>()),
    );
    expect(remote.calls, isEmpty);
  });

  test(
      'row of another user -> SyncPermanentException and nothing is pushed',
      () async {
    await seedReception('rec-other', operatorId: 'u2');
    final remote = _FakeRemote();
    final handler = handlerWith(
      remote: remote,
      sessions: _FakeSessions()..seed('tok'),
    );

    await expectLater(
      handler.handle(itemFor('rec-other')),
      throwsA(isA<SyncPermanentException>().having(
        (e) => e.message,
        'message',
        'La recepción pertenece a otro usuario: no se envía con esta sesión',
      )),
    );
    expect(remote.calls, isEmpty);
  });

  test('row without operator -> SyncPermanentException and nothing is pushed',
      () async {
    await seedReception('rec-orphan', operatorId: null);
    final remote = _FakeRemote();
    final handler = handlerWith(
      remote: remote,
      sessions: _FakeSessions()..seed('tok'),
    );

    await expectLater(
      handler.handle(itemFor('rec-orphan')),
      throwsA(isA<SyncPermanentException>().having(
        (e) => e.message,
        'message',
        'La recepción pertenece a otro usuario: no se envía con esta sesión',
      )),
    );
    expect(remote.calls, isEmpty);
  });

  test('401 -> refreshes the token once and retries with the new one',
      () async {
    await seedReception('rec-4');
    final remote = _FakeRemote()
      ..errors.add(const SyncUnauthorizedException('expired'));
    final refresher = _FakeRefresher();
    final handler = handlerWith(
      remote: remote,
      sessions: _FakeSessions()..seed('old-tok'),
      refresher: refresher,
    );

    await handler.handle(itemFor('rec-4'));

    expect(refresher.calls, 1);
    expect(remote.calls.map((c) => c.token), ['old-tok', 'new-tok']);
  });

  test('401 twice -> SyncPermanentException after a single refresh', () async {
    await seedReception('rec-5');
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
      handler.handle(itemFor('rec-5')),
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
    await seedReception('rec-6');
    final remote = _FakeRemote()
      ..errors.add(const SyncRetriableException('down'));
    final refresher = _FakeRefresher();
    final handler = handlerWith(
      remote: remote,
      sessions: _FakeSessions()..seed('tok'),
      refresher: refresher,
    );

    await expectLater(
      handler.handle(itemFor('rec-6')),
      throwsA(isA<SyncRetriableException>()),
    );
    expect(refresher.calls, 0);
  });
}

class _Call {
  _Call(this.reception, this.items, this.token);
  final Reception reception;
  final List<ReceptionItem> items;
  final String token;
}

class _FakeRemote implements ReceptionRemoteRepository {
  final List<_Call> calls = [];
  final List<Exception> errors = [];

  @override
  Future<void> push(
    Reception reception,
    List<ReceptionItem> items, {
    required String token,
  }) async {
    calls.add(_Call(reception, items, token));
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
