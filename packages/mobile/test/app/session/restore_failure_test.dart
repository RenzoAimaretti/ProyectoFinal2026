// Verifier probes for T39: start-up restore when the secure storage fails.
// Temporary: deleted before the verifier returns.
import 'package:drift/drift.dart' show Value;
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/auth/login_view.dart';
import 'package:mobile/app/home/dashboard_view.dart';
import 'package:mobile/data/services/app_database.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/repositories/token_vault.dart';
import 'package:mobile/main.dart';

import '../../session_fakes.dart';

class _ThrowingReadVault extends FakeTokenVault {
  @override
  Future<SessionTokens?> read() async => throw Exception('keystore reset');
}

Future<void> _row(AppDatabase db, {String token = '', String? ref}) => db
    .into(db.sessions)
    .insert(
      SessionsCompanion.insert(
        userId: 'u1',
        email: 'u@x.com',
        fullName: 'U',
        role: UserRole.operario,
        token: token,
        refreshToken: Value(ref),
        lastAccessedAt: DateTime(2026, 1, 1),
      ),
    );

void main() {
  testWidgets('a vault read that throws at start-up lands on login', (
    tester,
  ) async {
    final db = AppDatabase.forTesting(NativeDatabase.memory());
    await _row(db);
    await tester.pumpWidget(
      MyApp(database: db, tokenVault: _ThrowingReadVault()),
    );
    await tester.pumpAndSettle();
    expect(find.byType(LoginView), findsOneWidget);
    expect(find.byType(DashboardView), findsNothing);
    await db.close();
  });

  testWidgets('a vault read that never completes at start-up lands on login '
      'once it times out (H74)', (tester) async {
    final db = AppDatabase.forTesting(NativeDatabase.memory());
    await _row(db);
    final vault = FakeTokenVault()..hangingCalls = 1;
    await tester.pumpWidget(MyApp(database: db, tokenVault: vault));
    await tester.pump(const Duration(seconds: 6));
    await tester.pumpAndSettle();
    expect(find.byType(LoginView), findsOneWidget);
    expect(find.byType(DashboardView), findsNothing);
    await db.close();
  });

  testWidgets(
    'a legacy row whose migration write fails lands on login and keeps its tokens',
    (tester) async {
      final db = AppDatabase.forTesting(NativeDatabase.memory());
      await _row(db, token: 'legacy-a', ref: 'legacy-r');
      final vault = FakeTokenVault()..writeError = Exception('keystore');
      await tester.pumpWidget(MyApp(database: db, tokenVault: vault));
      await tester.pumpAndSettle();
      expect(find.byType(LoginView), findsOneWidget);
      final row = await tester.runAsync(
        () => db.select(db.sessions).getSingle(),
      );
      expect(row!.refreshToken, 'legacy-r');
      await db.close();
    },
  );
}
