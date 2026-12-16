// Verifier probes for T39 (H30, H71, H41 logout part, H56/H64/H66 under the
// new lock). Temporary: deleted before the verifier returns.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/app/session/session_controller.dart';
import 'package:mobile/data/repositories/drift_local_data_repository.dart';
import 'package:mobile/data/repositories/drift_session_repository.dart';
import 'package:mobile/data/repositories/path_provider_photo_storage_repository.dart';
import 'package:mobile/data/repositories/token_refresher.dart';
import 'package:mobile/data/services/app_database.dart';
import 'package:mobile/data/services/auth_api_service.dart';
import 'package:mobile/data/services/secure_token_vault.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/repositories/token_vault.dart';
import 'package:mobile/domain/usecases/logout_usecase.dart';

import 'drift_test_helper.dart';
import '../../domain/usecases/fakes.dart' show FakeAuthRepository;
import '../../session_fakes.dart';

Session _s(
  String userId, {
  String token = 'acc',
  String? ref = 'ref',
  String? firm = 'firm-a',
}) => Session(
  userId: userId,
  email: '$userId@x.com',
  fullName: 'U $userId',
  role: UserRole.operario,
  token: token,
  refreshToken: ref,
  companyId: firm,
  lastAccessedAt: DateTime(2026, 1, 1),
);

Future<void> _insertLegacy(
  AppDatabase db, {
  String userId = 'u1',
  String token = 'LEGACY_ACCESS_SECRET_0001',
  String? ref = 'LEGACY_REFRESH_SECRET_0001',
}) {
  return db
      .into(db.sessions)
      .insert(
        SessionsCompanion.insert(
          userId: userId,
          email: 'l@x.com',
          fullName: 'L',
          role: UserRole.operario,
          token: token,
          refreshToken: Value(ref),
          companyId: const Value('firm-a'),
          lastAccessedAt: DateTime(2026, 1, 1),
        ),
      );
}

/// Vault whose every operation can be held on a gate.
class GatedVault implements TokenVault {
  SessionTokens? stored;
  Completer<void>? gate;
  final started = Completer<void>();
  @override
  Future<SessionTokens?> read() async => stored;
  @override
  Future<void> write(SessionTokens t) async {
    final g = gate;
    if (g != null) {
      if (!started.isCompleted) started.complete();
      await g.future;
    }
    stored = t;
  }

  @override
  Future<void> delete() async => stored = null;
}

class ThrowingReadVault extends FakeTokenVault {
  @override
  Future<SessionTokens?> read() async => throw Exception('keystore broken');
}

void main() {
  group('P1 residue of migrated legacy tokens in the SQLite file', () {
    test('legacy tokens are not left in the database file bytes', () async {
      final dir = await Directory.systemTemp.createTemp('zz_verify_t39_');
      final file = File('${dir.path}/agrolify.sqlite');
      var db = AppDatabase.forTesting(NativeDatabase(file));
      await _insertLegacy(db);
      final repo = DriftSessionRepository(db, tokenVault: FakeTokenVault());
      final s = await repo.current();
      expect(s!.refreshToken, 'LEGACY_REFRESH_SECRET_0001');
      final rows = await db.select(db.sessions).get();
      expect(rows.single.token, isEmpty);
      await db.close();
      final found = <String>[];
      for (final f in dir.listSync().whereType<File>()) {
        final text = latin1.decode(f.readAsBytesSync(), allowInvalid: true);
        if (text.contains('LEGACY_REFRESH_SECRET_0001') ||
            text.contains('LEGACY_ACCESS_SECRET_0001')) {
          found.add(f.path.split(Platform.pathSeparator).last);
        }
      }
      await dir.delete(recursive: true);
      expect(found, isEmpty, reason: 'secret bytes still in $found');
    });

    test('tokens saved after H30 never reach the database file', () async {
      final dir = await Directory.systemTemp.createTemp('zz_verify_t39_');
      final file = File('${dir.path}/agrolify.sqlite');
      final db = AppDatabase.forTesting(NativeDatabase(file));
      final vault = FakeTokenVault();
      final repo = DriftSessionRepository(db, tokenVault: vault);
      await repo.save(
        _s('u1', token: 'NEW_ACCESS_SECRET_77', ref: 'NEW_REFRESH_SECRET_77'),
      );
      await repo.replaceIfCurrent(
        (s) => s.copyWith(
          token: 'ROT_ACCESS_SECRET_88',
          refreshToken: 'ROT_REFRESH_SECRET_88',
        ),
        userId: 'u1',
        refreshToken: 'NEW_REFRESH_SECRET_77',
      );
      await repo.replaceIfCurrent(
        (s) => s.copyWith(companyId: 'firm-b'),
        userId: 'u1',
        refreshToken: 'ROT_REFRESH_SECRET_88',
      );
      expect((await repo.current())!.companyId, 'firm-b');
      await db.close();
      final bytes = <String>[];
      for (final f in dir.listSync().whereType<File>()) {
        bytes.add(latin1.decode(f.readAsBytesSync(), allowInvalid: true));
      }
      await dir.delete(recursive: true);
      for (final b in bytes) {
        expect(b.contains('SECRET'), isFalse);
      }
    });
  });

  group('P2 lock scope', () {
    test(
      'a held lock on one database does not block another database',
      () async {
        final db1 = createTestDatabase();
        final db2 = createTestDatabase();
        final v1 = GatedVault()..gate = Completer<void>();
        final r1 = DriftSessionRepository(db1, tokenVault: v1);
        final r2 = DriftSessionRepository(db2, tokenVault: FakeTokenVault());
        final pending = r1.save(_s('u1'));
        await v1.started.future;
        await r2.save(_s('u2')).timeout(const Duration(seconds: 2));
        expect(
          (await r2.current().timeout(const Duration(seconds: 2)))!.userId,
          'u2',
        );
        v1.gate!.complete();
        await pending;
        await db1.close();
        await db2.close();
      },
    );

    test(
      'an update callback that throws releases the lock and changes nothing',
      () async {
        final db = createTestDatabase();
        final vault = FakeTokenVault();
        final repo = DriftSessionRepository(db, tokenVault: vault);
        await repo.save(_s('u1'));
        await expectLater(
          repo.replaceIfCurrent(
            (_) => throw StateError('boom'),
            userId: 'u1',
            refreshToken: 'ref',
          ),
          throwsStateError,
        );
        final s = await repo.current().timeout(const Duration(seconds: 2));
        expect(s!.token, 'acc');
        expect(vault.stored!.refreshToken, 'ref');
        await db.close();
      },
    );

    test('a vault read that throws releases the lock', () async {
      final db = createTestDatabase();
      final repo = DriftSessionRepository(db, tokenVault: ThrowingReadVault());
      await repo.save(_s('u1'));
      await expectLater(repo.current(), throwsException);
      await repo.clear().timeout(const Duration(seconds: 2));
      expect(await db.select(db.sessions).get(), isEmpty);
      await db.close();
    });
  });

  group('P3 vault/row crash consistency', () {
    late AppDatabase db;
    late FakeTokenVault vault;
    late DriftSessionRepository repo;
    setUp(() {
      db = createTestDatabase();
      vault = FakeTokenVault();
      repo = DriftSessionRepository(db, tokenVault: vault);
    });
    tearDown(() => db.close());

    Future<void> failInserts() => db.customStatement(
      "CREATE TRIGGER zz_fail_ins BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT, 'boom'); END",
    );
    Future<void> failDeletes() => db.customStatement(
      "CREATE TRIGGER zz_fail_del BEFORE DELETE ON sessions BEGIN SELECT RAISE(ABORT, 'boom'); END",
    );

    test(
      'refresh: vault written, row write fails -> rotated refresh token is kept',
      () async {
        await repo.save(_s('u1', firm: 'firm-b'));
        await failInserts();
        await expectLater(
          repo.replaceIfCurrent(
            (s) => s.copyWith(token: 'acc2', refreshToken: 'ref2'),
            userId: 'u1',
            refreshToken: 'ref',
          ),
          throwsA(anything),
        );
        await db.customStatement('DROP TRIGGER zz_fail_ins');
        final s = await repo.current();
        expect(s, isNotNull);
        expect(s!.userId, 'u1');
        expect(s.refreshToken, 'ref2');
        expect(s.token, 'acc2');
        expect(s.companyId, 'firm-b');
      },
    );

    test(
      'login of another user: vault written, row write fails -> no session for either user',
      () async {
        await repo.save(_s('u1'));
        await failInserts();
        await expectLater(
          repo.save(_s('u2', token: 'acc-b', ref: 'ref-b')),
          throwsA(anything),
        );
        await db.customStatement('DROP TRIGGER zz_fail_ins');
        expect((await db.select(db.sessions).get()).single.userId, 'u1');
        expect(await repo.current(), isNull);
      },
    );

    test(
      'clear: row delete fails after vault delete -> no session; retry removes the row',
      () async {
        await repo.save(_s('u1'));
        await failDeletes();
        await expectLater(repo.clear(), throwsA(anything));
        expect(vault.stored, isNull);
        expect(await repo.current(), isNull);
        await db.customStatement('DROP TRIGGER zz_fail_del');
        await repo.clear();
        expect(await db.select(db.sessions).get(), isEmpty);
      },
    );

    test(
      'clear: vault delete fails -> session intact; retry completes',
      () async {
        await repo.save(_s('u1'));
        vault.deleteError = Exception('keystore');
        await expectLater(repo.clear(), throwsException);
        expect((await repo.current())!.refreshToken, 'ref');
        vault.deleteError = null;
        await repo.clear();
        expect(await repo.current(), isNull);
        expect(await db.select(db.sessions).get(), isEmpty);
      },
    );

    test(
      'legacy row of u1 + vault entry of u2 -> u1 legacy tokens migrated, never u2',
      () async {
        vault.stored = const SessionTokens(
          userId: 'u2',
          accessToken: 'b-acc',
          refreshToken: 'b-ref',
        );
        await _insertLegacy(db);
        final s = await repo.current();
        expect(s!.userId, 'u1');
        expect(s.refreshToken, 'LEGACY_REFRESH_SECRET_0001');
        expect(vault.stored!.userId, 'u1');
        expect((await db.select(db.sessions).get()).single.token, isEmpty);
      },
    );

    test(
      'legacy migration: vault write fails, then succeeds on the next read',
      () async {
        await _insertLegacy(db);
        vault.writeError = Exception('keystore');
        await expectLater(repo.current(), throwsException);
        final row = (await db.select(db.sessions).get()).single;
        expect(row.refreshToken, 'LEGACY_REFRESH_SECRET_0001');
        vault.writeError = null;
        expect(
          (await repo.current())!.refreshToken,
          'LEGACY_REFRESH_SECRET_0001',
        );
        expect(
          (await db.select(db.sessions).get()).single.refreshToken,
          isNull,
        );
      },
    );

    test(
      'rows never hold a secret after login, refresh, firm change, restore and demo login',
      () async {
        Future<void> noSecret() async {
          for (final r in await db.select(db.sessions).get()) {
            expect(r.token, isEmpty);
            expect(r.refreshToken, isNull);
          }
        }

        await repo.save(_s('u1'));
        await noSecret();
        await repo.replaceIfCurrent(
          (s) => s.copyWith(token: 'a2', refreshToken: 'r2'),
          userId: 'u1',
          refreshToken: 'ref',
        );
        await noSecret();
        await repo.replaceIfCurrent(
          (s) => s.copyWith(companyId: 'f2'),
          userId: 'u1',
          refreshToken: 'r2',
        );
        await noSecret();
        await repo.current();
        await noSecret();
        await repo.save(_s('demo-operario', token: '', ref: null, firm: null));
        await noSecret();
        final demo = await repo.current();
        expect(demo!.userId, 'demo-operario');
        expect(demo.token, isEmpty);
      },
    );
  });

  group('P4 interleavings through TokenRefresher on the real repo', () {
    late AppDatabase db;
    late FakeTokenVault vault;
    late DriftSessionRepository repo;
    late Completer<http.Response> server;
    late TokenRefresher refresher;
    late LogoutUseCase logout;
    setUp(() {
      db = createTestDatabase();
      vault = FakeTokenVault();
      repo = DriftSessionRepository(db, tokenVault: vault);
      server = Completer<http.Response>();
      final api = AuthApiService(
        client: MockClient((_) => server.future),
        baseUrl: 'http://x',
      );
      refresher = TokenRefresher(api, repo);
      logout = LogoutUseCase(
        FakeAuthRepository(),
        repo,
        DriftLocalDataRepository(db),
        FakePhotoFilesCleaner(),
      );
    });
    tearDown(() => db.close());

    test(
      'refresh in flight, logout + login of another user, refresh succeeds -> new user kept',
      () async {
        await repo.save(_s('u1'));
        final f = refresher.refreshAccessToken();
        await Future<void>.delayed(const Duration(milliseconds: 20));
        await logout.execute();
        await repo.save(_s('u2', token: 'b-acc', ref: 'b-ref'));
        server.complete(
          http.Response(
            jsonEncode({'accessToken': 'a-new', 'refreshToken': 'r-new'}),
            200,
          ),
        );
        await expectLater(f, throwsA(isA<SyncSessionUnavailableException>()));
        final s = await repo.current();
        expect(s!.userId, 'u2');
        expect(s.refreshToken, 'b-ref');
        expect(vault.stored!.userId, 'u2');
      },
    );

    test(
      'refresh in flight, same user logs out and in again, refresh succeeds -> new login kept',
      () async {
        await repo.save(_s('u1'));
        final f = refresher.refreshAccessToken();
        await Future<void>.delayed(const Duration(milliseconds: 20));
        await logout.execute();
        await repo.save(_s('u1', token: 'acc-2nd', ref: 'ref-2nd'));
        server.complete(
          http.Response(
            jsonEncode({'accessToken': 'a-new', 'refreshToken': 'r-new'}),
            200,
          ),
        );
        await expectLater(f, throwsA(isA<SyncSessionUnavailableException>()));
        expect((await repo.current())!.refreshToken, 'ref-2nd');
      },
    );

    test(
      'firm change during a refresh whose vault write is held: both the rotated token and the firm survive',
      () async {
        final gated = FakeTokenVault();
        final r = DriftSessionRepository(db, tokenVault: gated);
        final controller = SessionController(
          sessionRepository: r,
          companyFilters: const [],
        );
        await r.save(_s('u1'));
        controller.adopt((await r.current())!);
        final gate = Completer<void>();
        gated.writeGate = gate;
        final refresh = r.replaceIfCurrent(
          (s) => s.copyWith(token: 'a2', refreshToken: 'r2'),
          userId: 'u1',
          refreshToken: 'ref',
        );
        await gated.writeStarted.future;
        final firm = controller.changeCompany('firm-z');
        await Future<void>.delayed(const Duration(milliseconds: 20));
        gate.complete();
        await refresh;
        await firm;
        final s = await r.current();
        expect(s!.refreshToken, 'r2');
        expect(s.token, 'a2');
        expect(s.companyId, 'firm-z');
        expect(controller.session!.companyId, 'firm-z');
        expect(controller.session!.refreshToken, 'r2');
      },
    );
  });

  group('P5 logout end to end with real adapters', () {
    test(
      'every failure point leaves a retryable state; success leaves nothing of the previous user',
      () async {
        final db = createTestDatabase();
        final vault = FakeTokenVault();
        final repo = DriftSessionRepository(db, tokenVault: vault);
        final docs = await Directory.systemTemp.createTemp(
          'zz_verify_t39_docs_',
        );
        final photos = PathProviderPhotoStorageRepository(
          documentsDirectory: () async => docs,
          temporaryDirectory: () async => Directory('${docs.path}/cache'),
        );
        final src = File('${docs.path}/src.jpg')..writeAsBytesSync([1, 2, 3]);
        final stored = await photos.copyToAppDocs(src.path);
        expect(File(stored).existsSync(), isTrue);
        await db
            .into(db.companies)
            .insert(
              CompaniesCompanion.insert(
                id: const Value('c1'),
                name: 'C',
                cuit: '1',
              ),
            );
        await repo.save(_s('u1'));
        final cleaner = _SwitchCleaner(photos);
        final logout = LogoutUseCase(
          FakeAuthRepository(),
          repo,
          DriftLocalDataRepository(db),
          cleaner,
        );

        // 1) clearAll fails midway -> nothing deleted, session intact.
        await db.customStatement(
          "CREATE TRIGGER zz_fail_c BEFORE DELETE ON companies BEGIN SELECT RAISE(ABORT, 'boom'); END",
        );
        await expectLater(logout.execute(), throwsA(anything));
        expect(await db.select(db.companies).get(), hasLength(1));
        expect(File(stored).existsSync(), isTrue);
        expect(await repo.current(), isNotNull);
        await db.customStatement('DROP TRIGGER zz_fail_c');

        // 2) photo deletion fails -> data gone, session intact.
        cleaner.error = Exception('io');
        await expectLater(logout.execute(), throwsException);
        expect(await db.select(db.companies).get(), isEmpty);
        expect(await repo.current(), isNotNull);
        cleaner.error = null;

        // 3) vault delete fails -> photos gone, session intact.
        vault.deleteError = Exception('keystore');
        await expectLater(logout.execute(), throwsException);
        expect(Directory('${docs.path}/photos').existsSync(), isFalse);
        expect(await repo.current(), isNotNull);
        vault.deleteError = null;

        // 4) retry completes.
        await logout.execute();
        expect(await repo.current(), isNull);
        expect(vault.stored, isNull);
        expect(await db.select(db.sessions).get(), isEmpty);
        expect(Directory('${docs.path}/photos').existsSync(), isFalse);
        await db.close();
        await docs.delete(recursive: true);
      },
    );
  });

  group('P6 SecureTokenVault malformed entries', () {
    for (final raw in <String>[
      'not json',
      '[]',
      'null',
      '"str"',
      '{"userId":1,"accessToken":"a"}',
      '{"userId":"u","accessToken":"a","refreshToken":5}',
      '{"userId":"u"}',
      '',
    ]) {
      test('malformed entry ${jsonEncode(raw)} reads as no tokens', () async {
        FlutterSecureStorage.setMockInitialValues({
          SecureTokenVault.storageKey: raw,
        });
        final vault = SecureTokenVault(const FlutterSecureStorage());
        expect(await vault.read(), isNull);
      });
    }

    test(
      'a malformed entry makes the stored row read as no session and a new login replaces it',
      () async {
        FlutterSecureStorage.setMockInitialValues({
          SecureTokenVault.storageKey: '{oops',
        });
        final db = createTestDatabase();
        final vault = SecureTokenVault(const FlutterSecureStorage());
        final repo = DriftSessionRepository(db, tokenVault: vault);
        await db.into(db.sessions).insert(_s('u1').copyWith().toRowForProbe());
        expect(await repo.current(), isNull);
        await repo.save(_s('u1', token: 'n', ref: 'nr'));
        expect((await repo.current())!.refreshToken, 'nr');
        await db.close();
      },
    );
  });
}

extension on Session {
  SessionsCompanion toRowForProbe() => SessionsCompanion.insert(
    userId: userId,
    email: email,
    fullName: fullName,
    role: role,
    token: '',
    lastAccessedAt: lastAccessedAt,
  );
}

class _SwitchCleaner extends FakePhotoFilesCleaner {
  _SwitchCleaner(this._real);
  final PathProviderPhotoStorageRepository _real;
  @override
  Future<void> deleteAll() async {
    final e = error;
    if (e != null) throw e;
    await _real.deleteAll();
  }
}
