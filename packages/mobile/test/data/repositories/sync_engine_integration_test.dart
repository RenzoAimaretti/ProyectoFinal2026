import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/app/auth/login_view_model.dart';
import 'package:mobile/data/repositories/daily_report_sync_handler.dart';
import 'package:mobile/data/repositories/drift_daily_report_repository.dart';
import 'package:mobile/data/repositories/drift_session_repository.dart';
import 'package:mobile/data/repositories/drift_sync_queue_store.dart';
import 'package:mobile/data/repositories/token_refresher.dart';
import 'package:mobile/data/services/app_database.dart'
    hide DailyReport, DailyReportItem;
import 'package:mobile/data/services/auth_api_service.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/daily_report.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/repositories/daily_report_remote_repository.dart';
import 'package:mobile/domain/repositories/session_repository.dart';
import 'package:mobile/domain/services/sync_delay_port.dart';
import 'package:mobile/domain/services/sync_engine.dart';
import 'package:mobile/domain/usecases/demo_login_usecase.dart';
import 'package:mobile/domain/usecases/login_usecase.dart';

import '../../session_fakes.dart';
import 'drift_test_helper.dart';

void main() {
  late AppDatabase db;
  late DriftDailyReportRepository reports;

  setUp(() async {
    db = createTestDatabase();
    reports = DriftDailyReportRepository(db);
    await db.into(db.companies).insert(CompaniesCompanion.insert(
        id: Value('company-1'), name: 'F', cuit: '30-12345678-9'));
    await db.into(db.clients).insert(
        ClientsCompanion.insert(id: Value('client-1'), name: 'C'));
    await db.into(db.farms).insert(FarmsCompanion.insert(
        id: Value('farm-1'), clientId: 'client-1', name: 'F', surface: 1));
    await db.into(db.lots).insert(LotsCompanion.insert(
        id: Value('lot-1'), farmId: 'farm-1', name: 'L', area: 1));
    await db.into(db.laborTypes).insert(
        LaborTypesCompanion.insert(id: Value('labor-1'), name: 'S'));
    await db.into(db.tasks).insert(TasksCompanion.insert(
        id: Value('task-1'),
        lotId: 'lot-1',
        laborTypeId: 'labor-1',
        status: 'PENDING'));
  });
  tearDown(() => db.close());

  DailyReport report(int day) => DailyReport(
        operatorId: 'u1',
        companyId: 'company-1',
        taskId: 'task-1',
        lotId: 'lot-1',
        laborTypeId: 'labor-1',
        date: DateTime(2026, 6, day),
        hectares: 1,
        hours: 1,
        status: DailyReportStatus.PENDING_APPROVAL,
      );

  Session session() => Session(
        userId: 'u1',
        email: 'e@e.com',
        fullName: 'U',
        role: UserRole.operario,
        token: 'expired',
        refreshToken: 'ref',
        lastAccessedAt: DateTime(2026, 1, 1),
      );

  Future<List<SyncQueueEntry>> queueRows() =>
      (db.select(db.syncQueue)..orderBy([(t) => OrderingTerm.asc(t.createdAt)]))
          .get();

  SyncEngine engineWith(MockClient authClient, SessionRepository sessions,
      DailyReportRemoteRepository remote, _Delayer delayer) {
    final handler = DailyReportSyncHandler(
      db: db,
      remoteRepository: remote,
      sessionRepository: sessions,
      tokenRefresher: TokenRefresher(
          AuthApiService(client: authClient, baseUrl: 'http://t'), sessions),
    );
    return SyncEngine(
      queue: DriftSyncQueueStore(db),
      handlers: {'DAILY_REPORT': handler},
      delayer: delayer,
    );
  }

  test('H32+H34: 401 then refresh 503 keeps session, rows PENDING, '
      'never FAILED', () async {
    await reports.create(report(1), const []);
    await Future<void>.delayed(const Duration(seconds: 1));
    await reports.create(report(2), const []);
    final sessions = _Sessions()..s = session();
    final delayer = _Delayer();
    final engine = engineWith(
      MockClient((_) async => http.Response('<html>502</html>', 503)),
      sessions,
      _Always401(),
      delayer,
    );

    await engine.runCycle();

    final rows = await queueRows();
    expect(rows.map((r) => r.status), ['PENDING', 'PENDING']);
    expect(rows.first.attempts, 5);
    expect(rows.last.attempts, 0);
    expect(sessions.cleared, isFalse);
    expect(sessions.s, isNotNull);
    expect(delayer.delays.length, 4);
  });

  test('H32: refresh socket error keeps session, row PENDING', () async {
    await reports.create(report(1), const []);
    final sessions = _Sessions()..s = session();
    final engine = engineWith(
      MockClient((_) async => throw const SocketException('down')),
      sessions,
      _Always401(),
      _Delayer(),
    );

    await engine.runCycle();

    final rows = await queueRows();
    expect(rows.single.status, 'PENDING');
    expect(sessions.cleared, isFalse);
  });

  test('H32: refresh 401 clears session; next rows stay PENDING, cycle ends',
      () async {
    await reports.create(report(1), const []);
    await Future<void>.delayed(const Duration(seconds: 1));
    await reports.create(report(2), const []);
    final sessions = _Sessions()..s = session();
    final delayer = _Delayer();
    final engine = engineWith(
      MockClient((_) async =>
          http.Response(jsonEncode({'message': 'revoked'}), 401)),
      sessions,
      _Always401(),
      delayer,
    );

    await engine.runCycle();

    final rows = await queueRows();
    expect(sessions.cleared, isTrue);
    // Row that triggered the refresh: FAILED (unchanged from baseline).
    expect(rows.first.status, 'FAILED');
    expect(rows.last.status, 'PENDING');
    expect(delayer.delays, isEmpty);
    expect(rows.any((r) => r.status == 'PROCESSING'), isFalse);
  });

  test('H73: a session read that fails keeps every row PENDING and ends the '
      'cycle', () async {
    await reports.create(report(1), const []);
    await Future<void>.delayed(const Duration(seconds: 1));
    await reports.create(report(2), const []);
    final sessions = _Sessions()
      ..s = session()
      ..readError = PlatformException(code: 'keystore', message: 'reset');
    final remote = _Ok();
    final delayer = _Delayer();
    final engine = engineWith(
      MockClient((_) async => http.Response('{}', 500)),
      sessions,
      remote,
      delayer,
    );

    await engine.runCycle();

    final rows = await queueRows();
    expect(rows.map((r) => r.status), ['PENDING', 'PENDING']);
    expect(rows.first.lastError, isNot(contains('Error inesperado')));
    expect(rows.last.lastError, isNull);
    expect(remote.calls, 0);
    expect(delayer.delays, isEmpty);
    expect(sessions.cleared, isFalse);
  });

  test('H73: a session read that fails during the token refresh keeps the '
      'row PENDING', () async {
    await reports.create(report(1), const []);
    final sessions = _Sessions()
      ..s = session()
      ..failReadsAfter = 1;
    final refreshCalls = <http.Request>[];
    final engine = engineWith(
      MockClient((request) async {
        refreshCalls.add(request);
        return http.Response('{}', 500);
      }),
      sessions,
      _Always401(),
      _Delayer(),
    );

    await engine.runCycle();

    final row = (await queueRows()).single;
    expect(row.status, 'PENDING');
    expect(row.lastError, isNot(contains('Error inesperado')));
    expect(refreshCalls, isEmpty);
    expect(sessions.cleared, isFalse);
  });

  test('H74: a vault read that never completes times out and keeps the row '
      'PENDING', () async {
    await reports.create(report(1), const []);
    final vault = FakeTokenVault();
    final sessions = DriftSessionRepository(
      db,
      tokenVault: vault,
      vaultTimeout: const Duration(milliseconds: 50),
    );
    await sessions.save(session());
    vault.hangingCalls = 1;
    final remote = _Ok();
    final engine = engineWith(
      MockClient((_) async => http.Response('{}', 500)),
      sessions,
      remote,
      _Delayer(),
    );

    await engine.runCycle();

    final row = (await queueRows()).single;
    expect(row.status, 'PENDING');
    expect(row.lastError, isNot(contains('Error inesperado')));
    expect(remote.calls, 0);
    expect((await sessions.current())!.refreshToken, 'ref');
  });

  for (final failing in ['clearIfCurrent', 'replaceIfCurrent']) {
    test('H73: a session store failure in $failing keeps the row PENDING',
        () async {
      await reports.create(report(1), const []);
      final sessions = _Sessions()
        ..s = session()
        ..writeError = PlatformException(code: 'keystore', message: 'reset');
      final engine = engineWith(
        MockClient((_) async => failing == 'clearIfCurrent'
            ? http.Response(jsonEncode({'message': 'revoked'}), 401)
            : http.Response(
                jsonEncode({'accessToken': 'a-1', 'refreshToken': 'r-1'}),
                200,
              )),
        sessions,
        _Always401(),
        _Delayer(),
      );

      await engine.runCycle();

      final row = (await queueRows()).single;
      expect(row.status, 'PENDING');
      expect(row.lastError, isNot(contains('Error inesperado')));
      expect(sessions.s?.refreshToken, 'ref');
    });
  }

  test('H33: 12 PHOTO rows older than a report do not block it', () async {
    for (var n = 0; n < 12; n++) {
      await db.into(db.syncQueue).insert(SyncQueueCompanion.insert(
          id: Value('p$n'),
          entity: 'PHOTO',
          entityId: 'x$n',
          operation: 'CREATE',
          createdAt: Value(DateTime(2020, 1, 1, 0, n))));
    }
    await reports.create(report(1), const []);
    final remote = _Ok();
    final sessions = _Sessions()..s = session();
    final engine = engineWith(
        MockClient((_) async => http.Response('', 500)), sessions, remote,
        _Delayer());

    await engine.runCycle();

    expect(remote.calls, 1);
    final rows = await queueRows();
    expect(rows.length, 12);
    expect(rows.every((r) => r.entity == 'PHOTO' && r.status == 'PENDING'),
        isTrue);
  });

  test('H36: after login + reset, an empty form cannot log in', () async {
    final login = _CountingLogin();
    final vm = LoginViewModel(
        loginUseCase: login, demoLoginUseCase: _NoDemo());
    vm.setEmail('a@b.com');
    vm.setPassword('secret1');
    expect(await vm.login(), isTrue);
    expect(vm.password, '');
    vm.reset();
    expect(vm.email, '');
    expect(vm.isLoggedIn, isFalse);
    expect(vm.session, isNull);
    expect(await vm.login(), isFalse);
    expect(login.calls, 1);
    // A failed login keeps what the user typed.
    login.fail = true;
    vm.setEmail('a@b.com');
    vm.setPassword('secret2');
    expect(await vm.login(), isFalse);
    expect(vm.password, 'secret2');
  });
}

class _Delayer implements SyncDelayPort {
  final List<Duration> delays = [];
  @override
  Future<void> delay(Duration d) async => delays.add(d);
}

class _Always401 implements DailyReportRemoteRepository {
  @override
  Future<void> push(DailyReport r, List<DailyReportItem> i,
          {required String token}) async =>
      throw const SyncUnauthorizedException('401');
}

class _Ok implements DailyReportRemoteRepository {
  int calls = 0;
  @override
  Future<void> push(DailyReport r, List<DailyReportItem> i,
      {required String token}) async {
    calls++;
  }
}

class _Sessions implements SessionRepository {
  @override
  Future<bool> clearIfCurrent({
    required String userId,
    required String? refreshToken,
  }) async {
    final writeError = this.writeError;
    if (writeError != null) throw writeError;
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
    final writeError = this.writeError;
    if (writeError != null) throw writeError;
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
  bool cleared = false;

  /// Thrown by every [current] when set (H73).
  Object? readError;

  /// When set, [current] works this many times and then throws (H73).
  int? failReadsAfter;
  int _reads = 0;

  /// Thrown by [clearIfCurrent] and [replaceIfCurrent] when set (H73).
  Object? writeError;

  @override
  Future<Session?> current() async {
    _reads++;
    final error = readError;
    if (error != null) throw error;
    final limit = failReadsAfter;
    if (limit != null && _reads > limit) {
      throw PlatformException(code: 'keystore', message: 'reset');
    }
    return s;
  }
  @override
  Future<void> save(Session session) async => s = session;
  @override
  Future<void> clear() async {
    cleared = true;
    s = null;
  }
}

class _CountingLogin implements LoginUseCase {
  int calls = 0;
  bool fail = false;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
  @override
  Future<Session> execute({required String email, required String password}) async {
    calls++;
    if (fail) throw Exception('bad');
    return Session(
        userId: 'u1',
        email: email,
        fullName: 'U',
        role: UserRole.operario,
        token: 't',
        lastAccessedAt: DateTime(2026, 1, 1));
  }
}

class _NoDemo implements DemoLoginUseCase {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
