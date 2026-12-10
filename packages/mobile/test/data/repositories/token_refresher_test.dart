import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/repositories/token_refresher.dart';
import 'package:mobile/data/services/auth_api_service.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/repositories/session_repository.dart';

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
