import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/repositories/drift_session_repository.dart';
import 'package:mobile/data/services/app_database.dart';
import 'package:mobile/data/services/auth_api_service.dart';
import 'package:mobile/data/sync/token_refresher.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/repositories/session_repository.dart';
import 'package:mobile/domain/usecases/logout_usecase.dart';

import '../../domain/usecases/fakes.dart'
    show FakeAuthRepository, FakeLocalDataRepository;
import '../../session_fakes.dart';
import '../repositories/drift_test_helper.dart';

/// 6.4 — `TokenRefresher`: ok persiste sesión nueva / falla limpia sesión.
void main() {
  Session sessionWithRefresh() => Session(
        userId: 'u1',
        email: 'e@e.com',
        fullName: 'U',
        role: UserRole.operario,
        token: 'old-token',
        refreshToken: 'old-ref',
        lastAccessedAt: DateTime(2026, 1, 1),
      );

  group('TokenRefresher', () {
    test('refresh ok: persiste sesión nueva y devuelve el access token', () async {
      final sessionRepo = _FakeSessionRepository()..seed(sessionWithRefresh());
      final mock = MockClient((request) async {
        expect(request.url.path, '/auth/refresh');
        return http.Response(
          jsonEncode({'accessToken': 'new-token', 'refreshToken': 'new-ref'}),
          200,
        );
      });
      final sut = TokenRefresher(
        AuthApiService(client: mock, baseUrl: 'http://test.api'),
        sessionRepo,
      );

      final token = await sut.refreshAccessToken();

      expect(token, 'new-token');
      expect(sessionRepo.saved!.token, 'new-token');
      expect(sessionRepo.saved!.refreshToken, 'new-ref');
      expect(sessionRepo.clearCalled, isFalse);
    });

    test('sin refreshToken: limpia y lanza SyncPermanentException', () async {
      final sessionRepo = _FakeSessionRepository()
        ..seed(Session(
          userId: 'u1',
          email: 'e@e.com',
          fullName: 'U',
          role: UserRole.operario,
          token: 'tok',
          lastAccessedAt: DateTime(2026, 1, 1),
        ));
      final sut = TokenRefresher(AuthApiService(), sessionRepo);

      await expectLater(
        sut.refreshAccessToken(),
        throwsA(isA<SyncPermanentException>()),
      );
      expect(sessionRepo.clearCalled, isTrue);
    });

    test('network error: keeps the session and throws SyncRetriableException '
        '(H32)', () async {
      final sessionRepo = _FakeSessionRepository()..seed(sessionWithRefresh());
      final mock = MockClient((request) async {
        throw http.ClientException('Connection refused');
      });
      final sut = TokenRefresher(
        AuthApiService(client: mock, baseUrl: 'http://test.api'),
        sessionRepo,
      );

      await expectLater(
        sut.refreshAccessToken(),
        throwsA(isA<SyncRetriableException>()),
      );
      expect(sessionRepo.clearCalled, isFalse);
      expect(sessionRepo.saved, isNull);
    });

    test('5xx with an HTML body: keeps the session and throws '
        'SyncRetriableException (H32)', () async {
      final sessionRepo = _FakeSessionRepository()..seed(sessionWithRefresh());
      final mock = MockClient((request) async {
        return http.Response('<html>502 Bad Gateway</html>', 502);
      });
      final sut = TokenRefresher(
        AuthApiService(client: mock, baseUrl: 'http://test.api'),
        sessionRepo,
      );

      await expectLater(
        sut.refreshAccessToken(),
        throwsA(isA<SyncRetriableException>()),
      );
      expect(sessionRepo.clearCalled, isFalse);
    });

    test('refresh falla (AuthException): limpia y lanza SyncPermanentException',
        () async {
      final sessionRepo = _FakeSessionRepository()..seed(sessionWithRefresh());
      final mock = MockClient((request) async {
        return http.Response(jsonEncode({'message': 'invalid'}), 401);
      });
      final sut = TokenRefresher(
        AuthApiService(client: mock, baseUrl: 'http://test.api'),
        sessionRepo,
      );

      await expectLater(
        sut.refreshAccessToken(),
        throwsA(isA<SyncPermanentException>()),
      );
      expect(sessionRepo.clearCalled, isTrue);
    });

    // Like the backend: every refresh token works once (rotation), a reused
    // one is answered 401.
    MockClient rotatingServer(List<String> received, {Completer<void>? gate}) {
      var issued = 0;
      return MockClient((request) async {
        final sent =
            (jsonDecode(request.body) as Map<String, dynamic>)['refreshToken']
                as String;
        if (received.contains(sent)) {
          received.add(sent);
          return http.Response(jsonEncode({'message': 'revoked'}), 401);
        }
        received.add(sent);
        if (gate != null) await gate.future;
        issued++;
        return http.Response(
          jsonEncode({
            'accessToken': 'access-$issued',
            'refreshToken': 'ref-$issued',
          }),
          200,
        );
      });
    }

    test(
      'concurrent calls share one refresh and keep the session (H37)',
      () async {
        final sessionRepo = _FakeSessionRepository()
          ..seed(sessionWithRefresh());
        final received = <String>[];
        final gate = Completer<void>();
        final sut = TokenRefresher(
          AuthApiService(
            client: rotatingServer(received, gate: gate),
            baseUrl: 'http://test.api',
          ),
          sessionRepo,
        );

        final first = sut.refreshAccessToken();
        final second = sut.refreshAccessToken();
        gate.complete();

        expect(await Future.wait([first, second]), ['access-1', 'access-1']);
        expect(received, ['old-ref']);
        expect(sessionRepo.clearCalled, isFalse);
        expect(sessionRepo.saved!.refreshToken, 'ref-1');
      },
    );

    test(
      'a later call refreshes again with the rotated refresh token',
      () async {
        final sessionRepo = _FakeSessionRepository()
          ..seed(sessionWithRefresh());
        final received = <String>[];
        final sut = TokenRefresher(
          AuthApiService(
            client: rotatingServer(received),
            baseUrl: 'http://test.api',
          ),
          sessionRepo,
        );

        expect(await sut.refreshAccessToken(), 'access-1');
        expect(await sut.refreshAccessToken(), 'access-2');
        expect(received, ['old-ref', 'ref-1']);
        expect(sessionRepo.saved!.refreshToken, 'ref-2');
      },
    );

    group('logout while a refresh is in flight (H56)', () {
      late AppDatabase db;
      late DriftSessionRepository sessions;

      setUp(() async {
        db = createTestDatabase();
        sessions = DriftSessionRepository(db, tokenVault: FakeTokenVault());
        await sessions.save(sessionWithRefresh());
      });
      tearDown(() => db.close());

      test('a refresh that completes after logout does not save the session '
          'again', () async {
        final gate = Completer<void>();
        final received = <String>[];
        final sut = TokenRefresher(
          AuthApiService(
            client: rotatingServer(received, gate: gate),
            baseUrl: 'http://test.api',
          ),
          sessions,
        );

        final refresh = sut.refreshAccessToken();
        while (received.isEmpty) {
          await Future<void>.delayed(Duration.zero);
        }
        await LogoutUseCase(
          FakeAuthRepository(),
          sessions,
          FakeLocalDataRepository(),
          FakePhotoFilesCleaner(),
        ).execute();
        gate.complete();

        await expectLater(
          refresh,
          throwsA(isA<SyncSessionUnavailableException>()),
        );
        expect(await sessions.current(), isNull);
      });

      test('a logout issued while the refresher checks the stored session '
          'still ends logged out', () async {
        // The logout's clear() is issued right after the refresher's first
        // repository access once the reply arrived: between its check and
        // its save, if those are two steps.
        final racing = _ClearDuringCheck(sessions);
        final sut = TokenRefresher(
          AuthApiService(
            client: rotatingServer(<String>[]),
            baseUrl: 'http://test.api',
          ),
          racing,
        );

        try {
          await sut.refreshAccessToken();
        } on SyncSessionUnavailableException {
          // Either outcome is fine; the session must not come back.
        }

        expect(racing.clearIssued, isTrue);
        expect(await sessions.current(), isNull);
      });

      test('a refresh that completes after another login keeps the new '
          'session', () async {
        final gate = Completer<void>();
        final received = <String>[];
        final sut = TokenRefresher(
          AuthApiService(
            client: rotatingServer(received, gate: gate),
            baseUrl: 'http://test.api',
          ),
          sessions,
        );
        final other = Session(
          userId: 'u2',
          email: 'o@e.com',
          fullName: 'O',
          role: UserRole.operario,
          token: 'other-token',
          refreshToken: 'other-ref',
          lastAccessedAt: DateTime(2026, 1, 2),
        );

        final refresh = sut.refreshAccessToken();
        while (received.isEmpty) {
          await Future<void>.delayed(Duration.zero);
        }
        await sessions.clear();
        await sessions.save(other);
        gate.complete();

        await expectLater(
          refresh,
          throwsA(isA<SyncSessionUnavailableException>()),
        );
        final stored = await sessions.current();
        expect(stored!.userId, 'u2');
        expect(stored.token, 'other-token');
        expect(stored.refreshToken, 'other-ref');
      });

      test('a firm change landing while the refresh is in flight is kept '
          '(H66)', () async {
        final gate = Completer<void>();
        final received = <String>[];
        final sut = TokenRefresher(
          AuthApiService(
            client: rotatingServer(received, gate: gate),
            baseUrl: 'http://test.api',
          ),
          sessions,
        );

        final refresh = sut.refreshAccessToken();
        while (received.isEmpty) {
          await Future<void>.delayed(Duration.zero);
        }
        final before = await sessions.current();
        await sessions.save(before!.copyWith(companyId: 'firm-b'));
        gate.complete();

        expect(await refresh, 'access-1');
        final stored = await sessions.current();
        expect(stored!.companyId, 'firm-b');
        expect(stored.token, 'access-1');
        expect(stored.refreshToken, 'ref-1');
      });

      test('without a logout, the refreshed session is saved', () async {
        final sut = TokenRefresher(
          AuthApiService(
            client: rotatingServer(<String>[]),
            baseUrl: 'http://test.api',
          ),
          sessions,
        );

        expect(await sut.refreshAccessToken(), 'access-1');
        final stored = await sessions.current();
        expect(stored!.token, 'access-1');
        expect(stored.refreshToken, 'ref-1');
      });

      // H72: the rejected refresh token belonged to the closed session; the
      // session stored now is another login and must survive.
      final relogins = {
        'another user': Session(
          userId: 'u2',
          email: 'o@e.com',
          fullName: 'O',
          role: UserRole.operario,
          token: 'other-token',
          refreshToken: 'other-ref',
          lastAccessedAt: DateTime(2026, 1, 2),
        ),
        'the same user': sessionWithRefresh().copyWith(
          token: 'fresh-token',
          refreshToken: 'fresh-ref',
        ),
      };
      for (final relogin in relogins.entries) {
        test('a refresh rejected after a logout and a login of '
            '${relogin.key} keeps the new session (H72)', () async {
          final gate = Completer<void>();
          final received = <String>[];
          final sut = TokenRefresher(
            AuthApiService(
              client: MockClient((request) async {
                received.add(request.url.path);
                await gate.future;
                return http.Response(jsonEncode({'message': 'revoked'}), 401);
              }),
              baseUrl: 'http://test.api',
            ),
            sessions,
          );

          final refresh = sut.refreshAccessToken();
          while (received.isEmpty) {
            await Future<void>.delayed(Duration.zero);
          }
          await sessions.clear();
          await sessions.save(relogin.value);
          gate.complete();

          await expectLater(
            refresh,
            throwsA(isA<SyncSessionUnavailableException>()),
          );
          final stored = await sessions.current();
          expect(stored, isNotNull);
          expect(stored!.userId, relogin.value.userId);
          expect(stored.token, relogin.value.token);
          expect(stored.refreshToken, relogin.value.refreshToken);
        });
      }

      test('a refresh that finds no session does not wipe a login queued '
          'behind its read (H72)', () async {
        await sessions.clear();
        final received = <String>[];
        final sut = TokenRefresher(
          AuthApiService(
            client: rotatingServer(received),
            baseUrl: 'http://test.api',
          ),
          sessions,
        );
        final other = relogins['another user']!;

        // The lock runs both in call order: the refresher reads no session,
        // then the login saves; nothing may clear after that.
        final refresh = sut.refreshAccessToken();
        final login = sessions.save(other);

        await expectLater(
          refresh,
          throwsA(isA<SyncSessionUnavailableException>()),
        );
        await login;
        expect(received, isEmpty);
        final stored = await sessions.current();
        expect(stored?.userId, 'u2');
        expect(stored?.refreshToken, 'other-ref');
      });
    });

    test('a failed refresh does not stay cached for the next call', () async {
      final sessionRepo = _FakeSessionRepository()..seed(sessionWithRefresh());
      var calls = 0;
      final mock = MockClient((request) async {
        calls++;
        if (calls == 1) return http.Response('<html>503</html>', 503);
        return http.Response(
          jsonEncode({'accessToken': 'new-token', 'refreshToken': 'new-ref'}),
          200,
        );
      });
      final sut = TokenRefresher(
        AuthApiService(client: mock, baseUrl: 'http://test.api'),
        sessionRepo,
      );

      await expectLater(
        sut.refreshAccessToken(),
        throwsA(isA<SyncRetriableException>()),
      );
      expect(await sut.refreshAccessToken(), 'new-token');
      expect(calls, 2);
    });
  });
}

class _FakeSessionRepository implements SessionRepository {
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
  bool clearCalled = false;
  Session? saved;

  void seed(Session session) => _session = session;

  @override
  Future<Session?> current() async => _session;

  @override
  Future<void> save(Session session) async {
    saved = session;
    _session = session;
  }

  @override
  Future<void> clear() async {
    clearCalled = true;
    _session = null;
  }
}

/// Issues the logout's `clear()` (without awaiting it) right after the
/// refresher's second repository access, which is its check of the stored
/// session once the server replied.
class _ClearDuringCheck implements SessionRepository {
  _ClearDuringCheck(this._inner);

  final DriftSessionRepository _inner;
  int _accesses = 0;
  bool clearIssued = false;

  void _afterAccess() {
    _accesses += 1;
    if (_accesses == 2) {
      clearIssued = true;
      unawaited(_inner.clear());
    }
  }

  @override
  Future<Session?> current() {
    final result = _inner.current();
    _afterAccess();
    return result;
  }

  @override
  Future<Session?> replaceIfCurrent(
    Session Function(Session stored) update, {
    required String userId,
    required String? refreshToken,
  }) {
    final result = _inner.replaceIfCurrent(
      update,
      userId: userId,
      refreshToken: refreshToken,
    );
    _afterAccess();
    return result;
  }

  @override
  Future<void> save(Session session) => _inner.save(session);

  @override
  Future<void> clear() => _inner.clear();

  @override
  Future<bool> clearIfCurrent({
    required String userId,
    required String? refreshToken,
  }) => _inner.clearIfCurrent(userId: userId, refreshToken: refreshToken);
}
