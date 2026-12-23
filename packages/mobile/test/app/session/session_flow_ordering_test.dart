// T48 verifier probes (H50): SessionFlow ordering, triggers and teardown.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/session/session_controller.dart';
import 'package:mobile/app/session/session_flow.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/services/sync_engine.dart';
import 'package:mobile/domain/usecases/logout_usecase.dart';
import 'package:mobile/domain/usecases/refresh_field_catalog_usecase.dart';
import 'package:mobile/domain/usecases/refresh_machine_service_counters_usecase.dart';
import 'package:mobile/domain/usecases/restore_session_usecase.dart';

import '../../domain/usecases/fakes.dart';

class _Restore implements RestoreSessionUseCase {
  final completer = Completer<Session?>();
  @override
  Future<Session?> execute() => completer.future;
}

class _Logout implements LogoutUseCase {
  _Logout(this.events);
  final List<String> events;
  Object? error;
  @override
  Future<void> execute({bool discardPending = false}) async {
    events.add('logout:$discardPending');
    final e = error;
    if (e != null) throw e;
  }
}

class _Engine implements SyncEngine {
  _Engine(this.events);
  final List<String> events;
  int cycles = 0;
  @override
  Future<void> runCycle() async {
    cycles++;
    events.add('cycle');
  }
}

class _Catalog implements RefreshFieldCatalogUseCase {
  _Catalog(this.events);
  final List<String> events;
  int calls = 0;
  @override
  Future<int> execute() async {
    calls++;
    events.add('catalog');
    return 0;
  }
}

Session _s(String user, {String token = 'tok', String? firm}) => Session(
  userId: user,
  email: '$user@x.test',
  fullName: user,
  role: UserRole.operario,
  token: token,
  companyId: firm,
  refreshToken: 'r-$user',
  lastAccessedAt: DateTime(2026, 1, 1),
);

class _Counters implements RefreshMachineServiceCountersUseCase {
  @override
  Future<void> execute() async {}
}

void main() {
  late List<String> events;
  late SessionController controller;
  late _Restore restore;
  late _Logout logout;
  late _Engine engine;
  late _Catalog catalog;
  final counters = _Counters();
  late StreamController<int> rows;
  late StreamController<bool> net;
  late bool online;
  late SessionFlow flow;

  setUp(() {
    events = [];
    controller = SessionController(
      sessionRepository: FakeSessionRepository(),
      companyFilters: [(c) => events.add('filter:$c')],
    );
    restore = _Restore();
    logout = _Logout(events);
    engine = _Engine(events);
    catalog = _Catalog(events);
    rows = StreamController<int>.broadcast();
    net = StreamController<bool>.broadcast();
    online = true;
    flow = SessionFlow(
      sessionController: controller,
      restoreSessionUseCase: restore,
      logoutUseCase: logout,
      syncEngine: engine,
      refreshFieldCatalogUseCase: catalog,
      refreshMachineServiceCountersUseCase: counters,
      queuedSyncRows: rows.stream,
      connectivityChanges: net.stream,
      checkOnline: () async => online,
      logoutResets: [
        () => events.add('reset:weather'),
        () => events.add('reset:login'),
      ],
    );
  });

  tearDown(() async {
    if (!restore.completer.isCompleted) restore.completer.complete(null);
    await rows.close();
    await net.close();
  });

  test('P1 triggers before the restore finishes never run a cycle', () async {
    flow.start();
    rows.add(0);
    await pumpEventQueue();
    rows.add(1);
    net.add(true);
    flow.appResumed();
    await pumpEventQueue();
    expect(engine.cycles, 0);
    expect(flow.restoring, isTrue);
    restore.completer.complete(_s('u1'));
    await pumpEventQueue();
    expect(engine.cycles, 1);
    expect(flow.session?.userId, 'u1');
  });

  test(
    'P2 restore order: filter, notify (restoring false), then sync and catalog',
    () async {
      var notifiedWhileRestoring = <bool>[];
      flow.addListener(() => notifiedWhileRestoring.add(flow.restoring));
      flow.start();
      restore.completer.complete(_s('u1', firm: 'f1'));
      await pumpEventQueue();
      expect(events.first, 'filter:f1');
      expect(events.skip(1).toSet(), {'cycle', 'catalog'});
      expect(notifiedWhileRestoring.last, isFalse);
    },
  );

  test('P3 login order: filter, then cycle and catalog', () async {
    flow.start();
    restore.completer.complete(null);
    await pumpEventQueue();
    events.clear();
    flow.loginSucceeded(_s('u2', firm: 'f2'));
    await pumpEventQueue();
    expect(events.first, 'filter:f2');
    expect(events.skip(1).toSet(), {'cycle', 'catalog'});
  });

  test(
    'P4 logout order and no cycle afterwards from the outbox or network',
    () async {
      flow.start();
      restore.completer.complete(_s('u1', firm: 'f1'));
      rows.add(3);
      await pumpEventQueue();
      events.clear();
      await flow.logout(discardPending: true);
      expect(events, [
        'logout:true',
        'reset:weather',
        'reset:login',
        'filter:null',
      ]);
      expect(flow.session, isNull);
      final before = engine.cycles;
      rows.add(4);
      net.add(true);
      flow.appResumed();
      await pumpEventQueue();
      expect(engine.cycles, before);
    },
  );

  test('P5 refused logout keeps the session and resets nothing', () async {
    flow.start();
    restore.completer.complete(_s('u1', firm: 'f1'));
    await pumpEventQueue();
    events.clear();
    logout.error = StateError('pending');
    await expectLater(flow.logout(discardPending: false), throwsStateError);
    expect(events, ['logout:false']);
    expect(flow.session?.userId, 'u1');
  });

  test(
    'P6 the online stream replays the last value across re-logins',
    () async {
      flow.start();
      restore.completer.complete(_s('u1'));
      await pumpEventQueue();
      final first = <bool>[];
      final a = flow.online.listen(first.add);
      net.add(false);
      await pumpEventQueue();
      await a.cancel();
      await flow.logout(discardPending: true);
      net.add(true);
      await pumpEventQueue();
      flow.loginSucceeded(_s('u2'));
      final second = <bool>[];
      final b = flow.online.listen(second.add);
      await pumpEventQueue();
      expect(first, [true, false]);
      expect(second, [true]);
      net.add(false);
      await pumpEventQueue();
      expect(second, [true, false]);
      await b.cancel();
    },
  );

  test(
    'P7 after dispose: no triggers, no listener on the controller, no throw',
    () async {
      flow.start();
      restore.completer.complete(_s('u1'));
      rows.add(1);
      await pumpEventQueue();
      final before = engine.cycles;
      var flowNotified = 0;
      flow.addListener(() => flowNotified++);
      flow.dispose();
      rows.add(5);
      net.add(true);
      await pumpEventQueue();
      expect(engine.cycles, before);
      // The flow must no longer listen: a controller change would otherwise
      // notify a disposed ChangeNotifier and throw.
      controller.adopt(_s('u9'));
      controller.clear();
      expect(flowNotified, 0);
      controller.dispose();
    },
  );

  test(
    'P8 a firm change uses the stored session and reaches the filters',
    () async {
      final repo = FakeSessionRepository();
      await repo.save(_s('u1', firm: 'f1'));
      final c2 = SessionController(
        sessionRepository: repo,
        companyFilters: [(c) => events.add('filter:$c')],
      );
      final f2 = SessionFlow(
        sessionController: c2,
        restoreSessionUseCase: restore,
        logoutUseCase: logout,
        syncEngine: engine,
        refreshFieldCatalogUseCase: catalog,
        refreshMachineServiceCountersUseCase: counters,
        queuedSyncRows: rows.stream,
        connectivityChanges: net.stream,
        checkOnline: () async => online,
      );
      f2.start();
      restore.completer.complete(await repo.current());
      await pumpEventQueue();
      f2.changeCompany('f2');
      await pumpEventQueue();
      expect(f2.session?.companyId, 'f2');
      expect((await repo.current())?.companyId, 'f2');
      expect(events.where((e) => e.startsWith('filter')).last, 'filter:f2');
      f2.dispose();
      c2.dispose();
    },
  );

  test('P9 offline gate and demo gate hold for every trigger', () async {
    flow.start();
    restore.completer.complete(_s('demo', token: ''));
    await pumpEventQueue();
    rows.add(0);
    rows.add(2);
    net.add(true);
    flow.appResumed();
    await pumpEventQueue();
    expect(engine.cycles, 0);
    online = false;
    flow.loginSucceeded(_s('u1'));
    rows.add(5);
    flow.appResumed();
    await pumpEventQueue();
    expect(engine.cycles, 0);
  });
}
