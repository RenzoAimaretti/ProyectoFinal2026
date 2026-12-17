import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/session/session_controller.dart';
import 'package:mobile/app/session/session_flow.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/services/sync_engine.dart';
import 'package:mobile/domain/usecases/logout_usecase.dart';
import 'package:mobile/domain/usecases/refresh_field_catalog_usecase.dart';
import 'package:mobile/domain/usecases/restore_session_usecase.dart';

import '../../domain/usecases/fakes.dart';

class _FakeRestore implements RestoreSessionUseCase {
  final completer = Completer<Session?>();

  @override
  Future<Session?> execute() => completer.future;
}

class _FakeLogout implements LogoutUseCase {
  final calls = <bool>[];
  Object? error;

  /// When set, the logout waits for it, like a slow storage clear.
  Completer<void>? gate;

  @override
  Future<void> execute({bool discardPending = false}) async {
    calls.add(discardPending);
    await gate?.future;
    final failure = error;
    if (failure != null) throw failure;
  }
}

class _FakeSyncEngine implements SyncEngine {
  int cycles = 0;
  Object? error;

  @override
  Future<void> runCycle() async {
    cycles++;
    final failure = error;
    if (failure != null) throw failure;
  }
}

class _FakeCatalogRefresh implements RefreshFieldCatalogUseCase {
  int calls = 0;
  Object? error;

  @override
  Future<int> execute() async {
    calls++;
    final failure = error;
    if (failure != null) throw failure;
    return 0;
  }
}

class _ThrowingSessionRepository extends FakeSessionRepository {
  @override
  Future<Session?> current() async => throw Exception('vault unreadable');
}

Session _session({String token = 'access', String? companyId}) => Session(
  userId: 'op-1',
  email: 'op@agrolify.test',
  fullName: 'Operario',
  role: UserRole.operario,
  token: token,
  companyId: companyId,
  refreshToken: 'refresh',
  lastAccessedAt: DateTime(2026, 1, 1),
);

void main() {
  late FakeSessionRepository sessions;
  late SessionController controller;
  late _FakeRestore restore;
  late _FakeLogout logout;
  late _FakeSyncEngine engine;
  late _FakeCatalogRefresh catalog;
  late StreamController<int> queuedRows;
  late StreamController<bool> connectivity;
  late Future<bool> Function() checkOnline;
  late List<String> events;
  late List<String?> companyFilter;
  late SessionFlow flow;

  SessionFlow build() => SessionFlow(
    sessionController: controller,
    restoreSessionUseCase: restore,
    logoutUseCase: logout,
    syncEngine: engine,
    refreshFieldCatalogUseCase: catalog,
    queuedSyncRows: queuedRows.stream,
    connectivityChanges: connectivity.stream,
    checkOnline: () => checkOnline(),
    operatorTargets: [(userId) => events.add('operator:$userId')],
    logoutResets: [
      () => events.add('reset weather'),
      () => events.add('reset login'),
    ],
  );

  /// Lets every pending microtask and stream event run.
  Future<void> settle() => pumpEventQueue();

  setUp(() {
    sessions = FakeSessionRepository();
    events = [];
    companyFilter = [];
    controller = SessionController(
      sessionRepository: sessions,
      companyFilters: [companyFilter.add],
    );
    restore = _FakeRestore();
    logout = _FakeLogout();
    engine = _FakeSyncEngine();
    catalog = _FakeCatalogRefresh();
    queuedRows = StreamController<int>.broadcast();
    connectivity = StreamController<bool>.broadcast();
    checkOnline = () async => true;
    flow = build();
  });

  tearDown(() async {
    if (!restore.completer.isCompleted) restore.completer.complete(null);
    await queuedRows.close();
    await connectivity.close();
  });

  group('start-up restore', () {
    test('is restoring with no session until the restore finishes', () async {
      flow.start();
      await settle();

      expect(flow.restoring, isTrue);
      expect(flow.session, isNull);
      expect(engine.cycles, 0);
      expect(catalog.calls, 0);
    });

    test('a stored session is shown, sets the operator, syncs and refreshes '
        'the catalog', () async {
      var notifications = 0;
      flow.addListener(() => notifications++);
      flow.start();

      restore.completer.complete(_session(companyId: 'firm-1'));
      await settle();

      expect(flow.restoring, isFalse);
      expect(flow.session?.userId, 'op-1');
      expect(companyFilter, ['firm-1']);
      expect(events, ['operator:op-1']);
      expect(engine.cycles, 1);
      expect(catalog.calls, 1);
      expect(notifications, greaterThanOrEqualTo(1));
    });

    test('with no stored session it lands on login and still refreshes the '
        'catalog, without a sync cycle', () async {
      flow.start();
      restore.completer.complete(null);
      await settle();

      expect(flow.restoring, isFalse);
      expect(flow.session, isNull);
      expect(events, isEmpty);
      expect(engine.cycles, 0);
      expect(catalog.calls, 1);
    });

    test('a restore that fails lands on login (H30)', () async {
      flow.start();
      restore.completer.completeError(Exception('keystore reset'));
      await settle();

      expect(flow.restoring, isFalse);
      expect(flow.session, isNull);
      expect(catalog.calls, 1);
    });

    test('a restore that finishes after dispose shows nothing', () async {
      var notifications = 0;
      flow
        ..addListener(() => notifications++)
        ..start()
        ..dispose();

      restore.completer.complete(_session());
      await settle();

      expect(flow.session, isNull);
      expect(events, isEmpty);
      expect(notifications, 0);
    });
  });

  group('sync gate', () {
    setUp(() async {
      flow.start();
      restore.completer.complete(null);
      await settle();
    });

    test('the demo session (empty token) never runs a cycle', () async {
      flow.loginSucceeded(_session(token: ''));
      await settle();

      expect(engine.cycles, 0);
      expect(catalog.calls, 2);
    });

    test('offline it does not run a cycle', () async {
      checkOnline = () async => false;
      flow.loginSucceeded(_session());
      await settle();

      expect(engine.cycles, 0);
    });

    test('a connectivity check that fails counts as online', () async {
      checkOnline = () async => throw Exception('no plugin');
      flow.loginSucceeded(_session());
      await settle();

      expect(engine.cycles, 1);
    });

    test('a cycle that throws is logged, not rethrown', () async {
      engine.error = StateError('database closed');
      flow.loginSucceeded(_session());
      await settle();

      expect(engine.cycles, 1);
      await expectLater(flow.runSync(), completes);
    });

    test('a catalog refresh that throws is logged, not rethrown', () async {
      catalog.error = Exception('offline');

      await expectLater(flow.refreshFieldCatalog(), completes);
    });
  });

  group('triggers', () {
    setUp(() async {
      flow.start();
      restore.completer.complete(_session());
      await settle();
      engine.cycles = 0;
      catalog.calls = 0;
    });

    test('a login shows the session, sets the operator, syncs and refreshes '
        'the catalog', () async {
      flow.loginSucceeded(_session(companyId: 'firm-2'));
      await settle();

      expect(flow.session?.companyId, 'firm-2');
      expect(events.last, 'operator:op-1');
      expect(engine.cycles, 1);
      expect(catalog.calls, 1);
    });

    test('a new outbox row runs a cycle; the first value does not', () async {
      queuedRows.add(0);
      await settle();
      expect(engine.cycles, 0);

      queuedRows.add(1);
      await settle();
      expect(engine.cycles, 1);
    });

    test('a network that comes back syncs and refreshes the catalog', () async {
      connectivity.add(true);
      await settle();

      expect(engine.cycles, 1);
      expect(catalog.calls, 1);
    });

    test('losing the network runs nothing', () async {
      connectivity.add(false);
      await settle();

      expect(engine.cycles, 0);
      expect(catalog.calls, 0);
    });

    test('resuming the app syncs and refreshes the catalog', () async {
      flow.appResumed();
      await settle();

      expect(engine.cycles, 1);
      expect(catalog.calls, 1);
    });
  });

  group('online state', () {
    test('publishes the first check and every change', () async {
      final seen = <bool>[];
      final subscription = flow.online.listen(seen.add);
      flow.start();
      await settle();
      connectivity.add(false);
      await settle();

      expect(seen, [true, false]);
      await subscription.cancel();
    });

    test('replays the last value to a new listener', () async {
      flow.start();
      await settle();
      connectivity.add(false);
      await settle();

      expect(await flow.online.first, isFalse);
    });

    test('a first check that fails publishes nothing', () async {
      checkOnline = () async => throw Exception('no plugin');
      final seen = <bool>[];
      final subscription = flow.online.listen(seen.add);
      flow.start();
      await settle();

      expect(seen, isEmpty);
      await subscription.cancel();
    });
  });

  group('firm change', () {
    test('stores the firm and filters the lists by it', () async {
      final stored = _session(companyId: 'firm-1');
      await sessions.save(stored);
      flow.loginSucceeded(stored);

      flow.changeFirm('firm-2');
      await settle();

      expect(flow.session?.companyId, 'firm-2');
      expect((await sessions.current())?.companyId, 'firm-2');
      expect(companyFilter.last, 'firm-2');
    });

    test('a storage failure is logged and keeps the shown session', () async {
      controller = SessionController(
        sessionRepository: _ThrowingSessionRepository(),
        companyFilters: const [],
      );
      flow = build()..loginSucceeded(_session(companyId: 'firm-1'));

      flow.changeFirm('firm-2');
      await settle();

      expect(flow.session?.companyId, 'firm-1');
    });
  });

  group('logout', () {
    setUp(() => flow.loginSucceeded(_session(companyId: 'firm-1')));

    test(
      'runs the use case, resets the forms, then drops the session',
      () async {
        events.clear();
        await flow.logout(discardPending: true);

        expect(logout.calls, [true]);
        expect(events, ['reset weather', 'reset login']);
        expect(flow.session, isNull);
        expect(companyFilter.last, isNull);
      },
    );

    test('a refused logout resets nothing and keeps the session', () async {
      events.clear();
      logout.error = Exception('pending rows');

      await expectLater(
        flow.logout(discardPending: false),
        throwsA(isA<Exception>()),
      );
      expect(logout.calls, [false]);
      expect(events, isEmpty);
      expect(flow.session?.userId, 'op-1');
    });

    test('a logout that finishes after dispose touches nothing', () async {
      events.clear();
      logout.gate = Completer<void>();
      final pending = flow.logout(discardPending: true);
      flow.dispose();
      controller.dispose();

      logout.gate!.complete();

      await expectLater(pending, completes);
      expect(logout.calls, [true]);
      expect(events, isEmpty);
    });
  });
}
