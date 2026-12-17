import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/drift_session_repository.dart';
import 'package:mobile/data/services/app_database.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/repositories/token_vault.dart';

import '../../session_fakes.dart';
import 'drift_test_helper.dart';

void main() {
  late AppDatabase db;
  late FakeTokenVault vault;
  late DriftSessionRepository sut;

  setUp(() {
    db = createTestDatabase();
    vault = FakeTokenVault();
    sut = DriftSessionRepository(db, tokenVault: vault);
  });

  tearDown(() => db.close());

  final session = Session(
    userId: 'u-1',
    email: 'test@test.com',
    fullName: 'Test User',
    role: UserRole.operario,
    token: 'jwt-token',
    lastAccessedAt: DateTime(2026, 1, 1),
  );

  Session withRefresh({String userId = 'u-1', String ref = 'jwt-refresh'}) =>
      Session(
        userId: userId,
        email: '$userId@test.com',
        fullName: 'Test User',
        role: UserRole.operario,
        token: 'jwt-token',
        refreshToken: ref,
        companyId: 'firm-a',
        lastAccessedAt: DateTime(2026, 1, 1),
      );

  /// The raw `sessions` rows, as they sit in the SQLite file.
  Future<List<SessionRow>> rawRows() => db.select(db.sessions).get();

  /// A session saved by a version that kept the tokens in SQLite (pre-H30).
  Future<void> insertLegacyRow({
    String userId = 'u-1',
    String token = 'legacy-access',
    String? refreshToken = 'legacy-refresh',
  }) {
    return db.into(db.sessions).insert(
          SessionsCompanion.insert(
            userId: userId,
            email: 'legacy@test.com',
            fullName: 'Legacy User',
            role: UserRole.operario,
            token: token,
            refreshToken: Value(refreshToken),
            companyId: const Value('firm-a'),
            lastAccessedAt: DateTime(2026, 1, 1),
          ),
        );
  }

  test('save + current: round-trip OK', () async {
    await sut.save(session);

    final stored = await sut.current();
    expect(stored, isNotNull);
    expect(stored!.email, 'test@test.com');
    expect(stored.fullName, 'Test User');
    expect(stored.token, 'jwt-token');
  });

  test('save + current: persiste refreshToken', () async {
    await sut.save(withRefresh());

    final stored = await sut.current();
    expect(stored!.refreshToken, 'jwt-refresh');
  });

  test('save reemplaza la sesión anterior (sesión única)', () async {
    await sut.save(session);

    final newSession = Session(
      userId: 'u-2',
      email: 'new@test.com',
      fullName: 'New User',
      role: UserRole.admin,
      token: 'jwt-new',
      lastAccessedAt: DateTime(2026, 2, 1),
    );
    await sut.save(newSession);

    final stored = await sut.current();
    expect(stored!.email, 'new@test.com');
    expect(stored.token, 'jwt-new');
  });

  test('clear → current devuelve null', () async {
    await sut.save(session);
    await sut.clear();

    final stored = await sut.current();
    expect(stored, isNull);
  });

  test('current sin sesión devuelve null', () async {
    final stored = await sut.current();
    expect(stored, isNull);
  });

  group('tokens out of SQLite (H30)', () {
    test('a login keeps both tokens in the vault and none in SQLite',
        () async {
      await sut.save(withRefresh());

      final row = (await rawRows()).single;
      expect(row.token, isEmpty);
      expect(row.refreshToken, isNull);
      expect(row.userId, 'u-1');
      expect(row.companyId, 'firm-a');
      expect(vault.stored!.userId, 'u-1');
      expect(vault.stored!.accessToken, 'jwt-token');
      expect(vault.stored!.refreshToken, 'jwt-refresh');
    });

    test('a token refresh writes the rotated tokens to the vault only',
        () async {
      await sut.save(withRefresh());

      final saved = await sut.replaceIfCurrent(
        (stored) => stored.copyWith(token: 'access-2', refreshToken: 'ref-2'),
        userId: 'u-1',
        refreshToken: 'jwt-refresh',
      );

      expect(saved!.token, 'access-2');
      final row = (await rawRows()).single;
      expect(row.token, isEmpty);
      expect(row.refreshToken, isNull);
      expect(vault.stored!.accessToken, 'access-2');
      expect(vault.stored!.refreshToken, 'ref-2');
      final stored = await sut.current();
      expect(stored!.token, 'access-2');
      expect(stored.refreshToken, 'ref-2');
    });

    test('a firm change keeps the tokens and stores the firm', () async {
      await sut.save(withRefresh());

      await sut.replaceIfCurrent(
        (stored) => stored.copyWith(companyId: 'firm-b'),
        userId: 'u-1',
        refreshToken: 'jwt-refresh',
      );

      final stored = await sut.current();
      expect(stored!.companyId, 'firm-b');
      expect(stored.token, 'jwt-token');
      expect(stored.refreshToken, 'jwt-refresh');
      expect((await rawRows()).single.token, isEmpty);
    });

    test('a session saved with its tokens in SQLite is migrated on the first '
        'read: tokens to the vault, columns emptied', () async {
      await insertLegacyRow();

      final stored = await sut.current();

      expect(stored!.userId, 'u-1');
      expect(stored.token, 'legacy-access');
      expect(stored.refreshToken, 'legacy-refresh');
      expect(stored.companyId, 'firm-a');
      expect(vault.stored!.userId, 'u-1');
      expect(vault.stored!.accessToken, 'legacy-access');
      expect(vault.stored!.refreshToken, 'legacy-refresh');
      final row = (await rawRows()).single;
      expect(row.token, isEmpty);
      expect(row.refreshToken, isNull);
      // Later reads come from the vault.
      final again = await sut.current();
      expect(again!.token, 'legacy-access');
      expect(vault.writes, 1);
    });

    test('a migration whose vault write fails keeps the tokens in SQLite',
        () async {
      await insertLegacyRow();
      vault.writeError = Exception('keystore unavailable');

      await expectLater(sut.current(), throwsException);

      final row = (await rawRows()).single;
      expect(row.token, 'legacy-access');
      expect(row.refreshToken, 'legacy-refresh');

      vault.writeError = null;
      expect((await sut.current())!.token, 'legacy-access');
      expect((await rawRows()).single.token, isEmpty);
    });

    test('tokens left in SQLite next to vaulted ones are emptied, the vault '
        'wins', () async {
      await insertLegacyRow(token: 'stale-access', refreshToken: 'stale-ref');
      vault.stored = const SessionTokens(
        userId: 'u-1',
        accessToken: 'vault-access',
        refreshToken: 'vault-ref',
      );

      final stored = await sut.current();

      expect(stored!.token, 'vault-access');
      expect(stored.refreshToken, 'vault-ref');
      final row = (await rawRows()).single;
      expect(row.token, isEmpty);
      expect(row.refreshToken, isNull);
    });

    test('tokens of another user in the vault are never paired with the '
        'stored session', () async {
      await sut.save(withRefresh());
      vault.stored = const SessionTokens(
        userId: 'u-2',
        accessToken: 'other-access',
        refreshToken: 'other-ref',
      );

      expect(await sut.current(), isNull);
    });

    test('a stored session without tokens anywhere reads as no session',
        () async {
      await sut.save(withRefresh());
      vault.stored = null;

      expect(await sut.current(), isNull);
    });

    test('clear removes the tokens from the vault and the session row',
        () async {
      await sut.save(withRefresh());

      await sut.clear();

      expect(vault.stored, isNull);
      expect(await rawRows(), isEmpty);
    });

    test('a clear whose row delete fails still leaves no session', () async {
      await sut.save(withRefresh());
      await db.customStatement(
        "CREATE TRIGGER block_session_delete BEFORE DELETE ON sessions "
        "BEGIN SELECT RAISE(ABORT, 'disk error'); END",
      );

      await expectLater(sut.clear(), throwsA(anything));

      expect(vault.stored, isNull);
      expect(await sut.current(), isNull);
    });

    test('a login whose vault write fails stores nothing', () async {
      vault.writeError = Exception('keystore unavailable');

      await expectLater(sut.save(withRefresh()), throwsException);

      expect(await rawRows(), isEmpty);
      vault.writeError = null;
      expect(await sut.current(), isNull);
    });

    test('a demo session without tokens round-trips', () async {
      final demo = Session(
        userId: 'demo',
        email: 'demo@agrolify.test',
        fullName: 'Demo',
        role: UserRole.operario,
        token: '',
        lastAccessedAt: DateTime(2026, 1, 1),
      );
      await sut.save(demo);

      final stored = await sut.current();
      expect(stored!.userId, 'demo');
      expect(stored.token, isEmpty);
      expect(stored.refreshToken, isNull);
    });
  });

  group('a vault call that never completes times out (H74)', () {
    const timeout = Duration(milliseconds: 50);
    late DriftSessionRepository timed;

    setUp(() => timed = DriftSessionRepository(
          db,
          tokenVault: vault,
          vaultTimeout: timeout,
        ));

    test('a hanging read fails with a timeout and frees the lock', () async {
      await timed.save(withRefresh());
      vault.hangingCalls = 1;

      await expectLater(timed.current(), throwsA(isA<TimeoutException>()));

      final stored = await timed.current();
      expect(stored!.userId, 'u-1');
      expect(stored.refreshToken, 'jwt-refresh');
    });

    test('a hanging login write fails with a timeout and stores no row',
        () async {
      vault.hangingCalls = 1;

      await expectLater(
        timed.save(withRefresh()),
        throwsA(isA<TimeoutException>()),
      );

      expect(await rawRows(), isEmpty);
      await timed.save(withRefresh(userId: 'u-2'));
      expect((await timed.current())!.userId, 'u-2');
    });

    test('a hanging clear fails with a timeout; the next clear works',
        () async {
      await timed.save(withRefresh());
      vault.hangingCalls = 1;

      await expectLater(timed.clear(), throwsA(isA<TimeoutException>()));

      await timed.clear();
      expect(vault.stored, isNull);
      expect(await rawRows(), isEmpty);
      expect(await timed.current(), isNull);
    });

    test('operations queued behind a hanging call still run, in order',
        () async {
      await timed.save(withRefresh());
      vault.hangingCalls = 1;

      final stuck = timed.current();
      final logout = timed.clear();
      final login = timed.save(withRefresh(userId: 'u-2', ref: 'ref-b'));

      await expectLater(stuck, throwsA(isA<TimeoutException>()));
      await logout;
      await login;
      final stored = await timed.current();
      expect(stored!.userId, 'u-2');
      expect(stored.refreshToken, 'ref-b');
    });

    test('the default timeout is a few seconds', () {
      expect(
        DriftSessionRepository.defaultVaultTimeout,
        const Duration(seconds: 5),
      );
    });
  });

  group('clearIfCurrent (H72)', () {
    test('clears the session it names, row and tokens', () async {
      await sut.save(withRefresh());

      final cleared = await sut.clearIfCurrent(
        userId: 'u-1',
        refreshToken: 'jwt-refresh',
      );

      expect(cleared, isTrue);
      expect(vault.stored, isNull);
      expect(await rawRows(), isEmpty);
      expect(await sut.current(), isNull);
    });

    test('keeps a session of another user or with another refresh token',
        () async {
      for (final stored in [
        withRefresh(userId: 'u-2'),
        withRefresh(ref: 'rotated'),
      ]) {
        await sut.save(stored);

        final cleared = await sut.clearIfCurrent(
          userId: 'u-1',
          refreshToken: 'jwt-refresh',
        );

        expect(cleared, isFalse);
        final kept = await sut.current();
        expect(kept!.userId, stored.userId);
        expect(kept.refreshToken, stored.refreshToken);
        expect(vault.deletes, 0);
      }
    });

    test('without a session it clears nothing', () async {
      final cleared = await sut.clearIfCurrent(
        userId: 'u-1',
        refreshToken: 'jwt-refresh',
      );

      expect(cleared, isFalse);
      expect(vault.deletes, 0);
    });

    test('issued while a new login writes its tokens, it keeps that login',
        () async {
      await sut.save(withRefresh());
      vault
        ..writeStarted = Completer<void>()
        ..writeGate = Completer<void>();
      final gate = vault.writeGate!;

      final login = sut.save(withRefresh(userId: 'u-2', ref: 'ref-b'));
      await vault.writeStarted.future;
      final clear = sut.clearIfCurrent(
        userId: 'u-1',
        refreshToken: 'jwt-refresh',
      );
      gate.complete();
      await login;

      expect(await clear, isFalse);
      final stored = await sut.current();
      expect(stored!.userId, 'u-2');
      expect(stored.refreshToken, 'ref-b');
    });
  });

  group('every session write is serialized (H56, H64, H66)', () {
    test('a logout issued while a refresh is writing its tokens wins',
        () async {
      await sut.save(withRefresh());
      vault
        ..writeStarted = Completer<void>()
        ..writeGate = Completer<void>();
      final gate = vault.writeGate!;

      final refresh = sut.replaceIfCurrent(
        (stored) => stored.copyWith(token: 'access-2', refreshToken: 'ref-2'),
        userId: 'u-1',
        refreshToken: 'jwt-refresh',
      );
      await vault.writeStarted.future;
      final logout = sut.clear();
      gate.complete();
      await refresh;
      await logout;

      expect(await sut.current(), isNull);
      expect(vault.stored, isNull);
      expect(await rawRows(), isEmpty);
    });

    test('a login issued while a refresh is writing its tokens is kept',
        () async {
      await sut.save(withRefresh());
      vault
        ..writeStarted = Completer<void>()
        ..writeGate = Completer<void>();
      final gate = vault.writeGate!;

      final refresh = sut.replaceIfCurrent(
        (stored) => stored.copyWith(token: 'access-2', refreshToken: 'ref-2'),
        userId: 'u-1',
        refreshToken: 'jwt-refresh',
      );
      await vault.writeStarted.future;
      final login = sut.save(withRefresh(userId: 'u-2', ref: 'u2-ref'));
      gate.complete();
      await refresh;
      await login;

      final stored = await sut.current();
      expect(stored!.userId, 'u-2');
      expect(stored.refreshToken, 'u2-ref');
    });

    test('a refresh queued behind a firm change keeps the firm (H66)',
        () async {
      await sut.save(withRefresh());

      final firm = sut.replaceIfCurrent(
        (stored) => stored.copyWith(companyId: 'firm-b'),
        userId: 'u-1',
        refreshToken: 'jwt-refresh',
      );
      final refresh = sut.replaceIfCurrent(
        (stored) => stored.copyWith(token: 'access-2', refreshToken: 'ref-2'),
        userId: 'u-1',
        refreshToken: 'jwt-refresh',
      );
      await Future.wait([firm, refresh]);

      final stored = await sut.current();
      expect(stored!.companyId, 'firm-b');
      expect(stored.token, 'access-2');
      expect(stored.refreshToken, 'ref-2');
    });

    test('a failed write does not block the next one', () async {
      await sut.save(withRefresh());
      vault.writeError = Exception('keystore unavailable');
      await expectLater(
        sut.replaceIfCurrent(
          (stored) => stored.copyWith(token: 'access-2', refreshToken: 'ref-2'),
          userId: 'u-1',
          refreshToken: 'jwt-refresh',
        ),
        throwsException,
      );
      vault.writeError = null;

      await sut.clear();
      expect(await sut.current(), isNull);
    });

    test('two repositories on the same database share the lock', () async {
      final other = DriftSessionRepository(db, tokenVault: vault);
      await sut.save(withRefresh());
      vault
        ..writeStarted = Completer<void>()
        ..writeGate = Completer<void>();
      final gate = vault.writeGate!;

      final refresh = sut.replaceIfCurrent(
        (stored) => stored.copyWith(token: 'access-2', refreshToken: 'ref-2'),
        userId: 'u-1',
        refreshToken: 'jwt-refresh',
      );
      await vault.writeStarted.future;
      final logout = other.clear();
      gate.complete();
      await refresh;
      await logout;

      expect(await sut.current(), isNull);
    });
  });
}
