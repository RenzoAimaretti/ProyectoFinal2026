// T48 verifier probes (H50) on the real composition root with real async:
// restore, login, logout, firm filters, operator, online stream, dispose.
import 'dart:io';

import 'package:drift/drift.dart' show Value;
import 'package:flutter/services.dart';
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/composition/app_dependencies.dart';
import 'package:mobile/data/services/app_database.dart';
import 'package:mobile/domain/models/enums.dart';

import '../session_fakes.dart';

Future<void> _until(bool Function() done) async {
  for (var i = 0; i < 300 && !done(); i++) {
    await Future<void>.delayed(const Duration(milliseconds: 10));
  }
  expect(done(), isTrue);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  // Logout empties the photo folder; the host has no path_provider plugin.
  final docs = Directory.systemTemp.createTempSync('t48_docs');
  TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
      .setMockMethodCallHandler(
        const MethodChannel('plugins.flutter.io/path_provider'),
        (call) async => docs.path,
      );

  late AppDatabase db;
  setUp(() => db = AppDatabase.forTesting(NativeDatabase.memory()));
  tearDown(() => db.close());

  test(
    'D1 legacy session restores with its firm filter and operator (H42)',
    () async {
      await db
          .into(db.sessions)
          .insert(
            SessionsCompanion.insert(
              userId: 'u1',
              email: 'u@x.com',
              fullName: 'U',
              role: UserRole.operario,
              token: 'legacy-access',
              refreshToken: const Value('legacy-r'),
              companyId: const Value('firm-a'),
              lastAccessedAt: DateTime(2026, 1, 1),
            ),
          );
      final deps = AppDependencies(database: db, tokenVault: FakeTokenVault());
      expect(deps.receptionFormViewModel.operatorId, 'demo-operario');
      final flow = deps.sessionFlow..start();
      await _until(() => !flow.restoring);
      expect(flow.session?.userId, 'u1');
      expect(flow.session?.token, 'legacy-access');
      expect(deps.dailyReportsViewModel.companyId, 'firm-a');
      expect(deps.machineActivitiesViewModel.companyId, 'firm-a');
      expect(deps.receptionFormViewModel.operatorId, 'u1');
      expect(deps.machineActivityFormViewModel.operatorId, 'u1');
      expect(deps.machineUsageFormViewModel.operatorId, 'u1');
      deps.dispose();
    },
  );

  test('D2 demo login, logout, login again: operator, filters reset, login '
      'form reset, same online stream', () async {
    final deps = AppDependencies(database: db, tokenVault: FakeTokenVault());
    final flow = deps.sessionFlow..start();
    await _until(() => !flow.restoring);
    expect(flow.session, isNull);
    final online = flow.online;

    Future<void> login() async {
      expect(await deps.loginViewModel.demoLogin(), isTrue);
      flow.loginSucceeded(deps.loginViewModel.session!);
    }

    await login();
    final user = flow.session!.userId;
    expect(deps.receptionFormViewModel.operatorId, user);
    expect(deps.machineActivityFormViewModel.operatorId, user);
    expect(deps.machineUsageFormViewModel.operatorId, user);
    expect(deps.dailyReportsViewModel.companyId, flow.session!.companyId);

    await flow.logout(discardPending: true);
    expect(flow.session, isNull);
    expect(deps.loginViewModel.session, isNull);
    expect(deps.loginViewModel.email, '');
    expect(deps.dailyReportsViewModel.companyId, isNull);
    expect(deps.machineActivitiesViewModel.companyId, isNull);

    await login();
    expect(identical(flow.online, online), isTrue);
    deps.dispose();
  });

  test(
    'D3 a logout with a pending row is refused and keeps everything',
    () async {
      final deps = AppDependencies(database: db, tokenVault: FakeTokenVault());
      final flow = deps.sessionFlow..start();
      await _until(() => !flow.restoring);
      await deps.loginViewModel.demoLogin();
      flow.loginSucceeded(deps.loginViewModel.session!);
      await db
          .into(db.syncQueue)
          .insert(
            SyncQueueCompanion.insert(
              entity: 'DAILY_REPORT',
              entityId: 'x',
              operation: 'CREATE',
            ),
          );
      Object? error;
      try {
        await flow.logout(discardPending: false);
      } catch (e) {
        error = e;
      }
      expect(error, isNotNull);
      expect(flow.session, isNotNull);
      expect(deps.loginViewModel.session, isNotNull);
      deps.dispose();
    },
  );

  test('D4 dispose leaves the given database open; later outbox rows and '
      'listeners do not throw', () async {
    final deps = AppDependencies(database: db, tokenVault: FakeTokenVault());
    var notified = 0;
    final flow = deps.sessionFlow
      ..addListener(() => notified++)
      ..start();
    await _until(() => !flow.restoring);
    deps.dispose();
    final before = notified;
    await db
        .into(db.syncQueue)
        .insert(
          SyncQueueCompanion.insert(
            entity: 'DAILY_REPORT',
            entityId: 'y',
            operation: 'CREATE',
          ),
        );
    await Future<void>.delayed(const Duration(milliseconds: 50));
    expect(await db.select(db.syncQueue).get(), hasLength(1));
    expect(notified, before);
  });

  test('D5 dispose while the restore is still running shows nothing and '
      'does not throw', () async {
    final vault = FakeTokenVault()..hangingCalls = 1;
    final deps = AppDependencies(database: db, tokenVault: vault);
    var notified = 0;
    deps.sessionFlow
      ..addListener(() => notified++)
      ..start();
    deps.dispose();
    await Future<void>.delayed(const Duration(seconds: 6));
    expect(notified, 0);
  });
}
