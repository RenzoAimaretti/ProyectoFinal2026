import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/repositories/http_auth_repository.dart';
import 'package:mobile/data/services/auth_api_service.dart';
import 'package:mobile/domain/errors.dart';

/// H57 — `HttpAuthRepository` through the real `AuthApiService` over a
/// `MockClient`: login mapping to `Session`, error mapping and logout.
HttpAuthRepository _repository(MockClientHandler handler) => HttpAuthRepository(
  apiService: AuthApiService(
    client: MockClient(handler),
    baseUrl: 'http://test.api',
  ),
);

String _loginBody({String email = 'juan.perez@firma.com'}) => jsonEncode({
  'accessToken': 'access-token',
  'refreshToken': 'refresh-token',
  'user': {
    'id': 'user-1',
    'email': email,
    'role': 'OPERARIO',
    'firmaId': 'company-1',
  },
});

void main() {
  group('login', () {
    test('posts the credentials and maps the response to a Session', () async {
      late http.Request sent;
      final repository = _repository((request) async {
        sent = request;
        return http.Response(_loginBody(), 200);
      });
      final before = DateTime.now();

      final session = await repository.login(
        email: 'juan.perez@firma.com',
        password: 'secret',
      );

      expect(sent.method, 'POST');
      expect(sent.url.toString(), 'http://test.api/auth/login');
      expect(sent.headers['Content-Type'], startsWith('application/json'));
      expect(sent.headers.containsKey('Authorization'), isFalse);
      expect(jsonDecode(sent.body), {
        'email': 'juan.perez@firma.com',
        'password': 'secret',
      });

      expect(session.userId, 'user-1');
      expect(session.email, 'juan.perez@firma.com');
      expect(session.fullName, 'juan.perez');
      expect(session.role, 'OPERARIO');
      expect(session.token, 'access-token');
      expect(session.refreshToken, 'refresh-token');
      expect(session.companyId, 'company-1');
      expect(session.lastAccessedAt.isBefore(before), isFalse);
    });

    test('an email without @ is used whole as the full name', () async {
      final repository = _repository(
        (_) async => http.Response(_loginBody(email: 'operario'), 200),
      );

      final session = await repository.login(email: 'operario', password: 'x');

      expect(session.fullName, 'operario');
    });

    test('401 throws invalidCredentials with the server message', () async {
      final repository = _repository(
        (_) async => http.Response(jsonEncode({'message': 'Bad login'}), 401),
      );

      await expectLater(
        repository.login(email: 'a@b.c', password: 'x'),
        throwsA(
          isA<LoginFailedException>()
              .having(
                (e) => e.failure,
                'failure',
                LoginFailure.invalidCredentials,
              )
              .having((e) => e.serverMessage, 'serverMessage', 'Bad login'),
        ),
      );
    });

    test('the transport error never crosses the port (H47)', () async {
      final repository = _repository(
        (_) async => http.Response(jsonEncode({'message': 'Bad login'}), 401),
      );

      await expectLater(
        repository.login(email: 'a@b.c', password: 'x'),
        throwsA(isNot(isA<AuthException>())),
      );
    });

    test(
      '423 throws accountLocked with the remaining seconds',
      () async {
        final repository = _repository(
          (_) async => http.Response(
            jsonEncode({'message': 'Locked', 'remainingSeconds': 90}),
            423,
          ),
        );

        await expectLater(
          repository.login(email: 'a@b.c', password: 'x'),
          throwsA(
            isA<LoginFailedException>()
                .having((e) => e.failure, 'failure', LoginFailure.accountLocked)
                .having((e) => e.remainingSeconds, 'remainingSeconds', 90)
                .having((e) => e.serverMessage, 'serverMessage', 'Locked'),
          ),
        );
      },
    );

    test('another 4xx throws rejected with the server message', () async {
      final repository = _repository(
        (_) async => http.Response(jsonEncode({'message': 'Invalid'}), 400),
      );

      await expectLater(
        repository.login(email: 'a@b.c', password: 'x'),
        throwsA(
          isA<LoginFailedException>()
              .having((e) => e.failure, 'failure', LoginFailure.rejected)
              .having((e) => e.serverMessage, 'serverMessage', 'Invalid'),
        ),
      );
    });

    test('5xx with a JSON body throws serverUnavailable', () async {
      final repository = _repository(
        (_) async => http.Response(jsonEncode({'message': 'Down'}), 500),
      );

      await expectLater(
        repository.login(email: 'a@b.c', password: 'x'),
        throwsA(
          isA<LoginFailedException>().having(
            (e) => e.failure,
            'failure',
            LoginFailure.serverUnavailable,
          ),
        ),
      );
    });

    test(
      '5xx with a non-JSON body says the server is down, not the network '
      '(H67)',
      () async {
        final repository = _repository(
          (_) async => http.Response('<html>Bad Gateway</html>', 502),
        );

        await expectLater(
          repository.login(email: 'a@b.c', password: 'x'),
          throwsA(
            isA<LoginFailedException>()
                .having(
                  (e) => e.failure,
                  'failure',
                  LoginFailure.serverUnavailable,
                )
                .having((e) => e.serverMessage, 'serverMessage', isNull),
          ),
        );
      },
    );

    test('a network exception throws noConnection', () async {
      final repository = _repository(
        (_) async => throw const SocketException('offline'),
      );

      await expectLater(
        repository.login(email: 'a@b.c', password: 'x'),
        throwsA(
          isA<LoginFailedException>().having(
            (e) => e.failure,
            'failure',
            LoginFailure.noConnection,
          ),
        ),
      );
    });

    test('an unreadable 200 body throws invalidResponse', () async {
      final repository = _repository(
        (_) async => http.Response('<html>ok</html>', 200),
      );

      await expectLater(
        repository.login(email: 'a@b.c', password: 'x'),
        throwsA(
          isA<LoginFailedException>().having(
            (e) => e.failure,
            'failure',
            LoginFailure.invalidResponse,
          ),
        ),
      );
    });
  });

  group('logout', () {
    test('posts the refresh token to /auth/logout', () async {
      final requests = <http.Request>[];
      final repository = _repository((request) async {
        requests.add(request);
        return http.Response('', 204);
      });

      await repository.logout(refreshToken: 'refresh-token');

      expect(requests, hasLength(1));
      expect(requests.single.method, 'POST');
      expect(requests.single.url.toString(), 'http://test.api/auth/logout');
      expect(jsonDecode(requests.single.body), {
        'refreshToken': 'refresh-token',
      });
    });

    test('a null or empty refresh token sends no request', () async {
      var requests = 0;
      final repository = _repository((_) async {
        requests++;
        return http.Response('', 204);
      });

      await repository.logout();
      await repository.logout(refreshToken: '');

      expect(requests, 0);
    });

    test('a server error or network failure is swallowed', () async {
      await _repository(
        (_) async => http.Response('', 500),
      ).logout(refreshToken: 'r');
      await _repository(
        (_) async => throw const SocketException('offline'),
      ).logout(refreshToken: 'r');
    });
  });
}
