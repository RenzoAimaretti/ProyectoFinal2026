import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/composition/app_dependencies.dart';
import 'package:mobile/data/services/app_database.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/repositories/token_vault.dart';

import '../session_fakes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late AppDatabase db;
  late FakeTokenVault vault;

  setUp(() {
    db = AppDatabase.forTesting(NativeDatabase.memory());
    vault = FakeTokenVault();
  });

  tearDown(() => db.close());

  test('builds the graph without starting the session flow', () {
    final dependencies = AppDependencies(database: db, tokenVault: vault);

    expect(dependencies.sessionFlow.restoring, isTrue);
    expect(dependencies.sessionFlow.session, isNull);
    dependencies.dispose();
  });

  test('restores the session stored in the given database and vault', () async {
    await db
        .into(db.sessions)
        .insert(
          SessionsCompanion.insert(
            userId: 'op-1',
            email: 'op@agrolify.test',
            fullName: 'Operario Uno',
            role: UserRole.operario,
            token: '',
            lastAccessedAt: DateTime(2026, 1, 1),
          ),
        );
    vault.stored = const SessionTokens(
      userId: 'op-1',
      accessToken: 'access',
      refreshToken: 'refresh',
    );
    final dependencies = AppDependencies(database: db, tokenVault: vault);
    final flow = dependencies.sessionFlow..start();

    while (flow.restoring) {
      await Future<void>.delayed(const Duration(milliseconds: 10));
    }

    expect(flow.session?.userId, 'op-1');
    expect(flow.session?.token, 'access');
    dependencies.dispose();
  });

  test('dispose leaves open a database it did not open', () async {
    AppDependencies(database: db, tokenVault: vault).dispose();

    expect(await db.select(db.sessions).get(), isEmpty);
  });
}
