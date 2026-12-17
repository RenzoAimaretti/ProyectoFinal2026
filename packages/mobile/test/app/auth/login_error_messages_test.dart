import 'dart:convert';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/app/auth/login_view_model.dart';
import 'package:mobile/data/repositories/drift_session_repository.dart';
import 'package:mobile/data/services/secure_token_vault.dart';
import 'package:mobile/data/repositories/http_auth_repository.dart';
import 'package:mobile/data/services/app_database.dart' show AppDatabase;
import 'package:mobile/data/services/auth_api_service.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/repositories/session_repository.dart';
import 'package:mobile/domain/usecases/demo_login_usecase.dart';
import 'package:mobile/domain/usecases/login_usecase.dart';

/// T35 (H47, H44 login part) — the message the login screen shows for each
/// backend answer, end to end through AuthApiService, HttpAuthRepository
/// (AuthException → LoginFailedException), LoginUseCase and the view model.

class _NoDemo implements DemoLoginUseCase {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FailingDemo implements DemoLoginUseCase {
  @override
  Future<Session> execute() async => throw StateError('db /data/x.sqlite');

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _BrokenSessions implements SessionRepository {
  @override
  Future<void> save(Session session) async =>
      throw Exception('SqliteException(11): disk I/O /data/app.sqlite');

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

final _okBody = jsonEncode({
  'accessToken': 'a',
  'refreshToken': 'r',
  'user': {'id': 'u1', 'email': 'a@b.com', 'role': 'OPERARIO', 'firmaId': 'c1'},
});

const _unavailable =
    'El servidor no está disponible. Intente nuevamente más tarde.';
const _offline = 'No se pudo conectar con el servidor. Verifique su conexión.';
const _unexpected = 'No se pudo iniciar sesión. Intente nuevamente.';

void main() {
  Future<LoginViewModel> loginWith(
    MockClientHandler backend, {
    SessionRepository? sessions,
  }) async {
    final db = AppDatabase.forTesting(NativeDatabase.memory());
    addTearDown(db.close);
    final vm = LoginViewModel(
      loginUseCase: LoginUseCase(
        HttpAuthRepository(
          apiService: AuthApiService(
            client: MockClient(backend),
            baseUrl: 'http://t',
          ),
        ),
        sessions ?? DriftSessionRepository(db, tokenVault: InMemoryTokenVault()),
      ),
      demoLoginUseCase: _NoDemo(),
    );
    vm
      ..setEmail('a@b.com')
      ..setPassword('secret1');
    expect(await vm.login(), isFalse);
    expect(vm.isLoading, isFalse);
    return vm;
  }

  final cases = <String, (MockClientHandler, String)>{
    // Unchanged from the baseline.
    '401 with the backend text': (
      (_) async => http.Response('{"message":"Credenciales inválidas"}', 401),
      'Credenciales inválidas',
    ),
    '401 with no body': (
      (_) async => http.Response('', 401),
      'Usuario o contraseña incorrectos',
    ),
    '423 with the lockout text': (
      (_) async => http.Response(
        '{"message":"Bloqueada 5 min","remainingSeconds":300}',
        423,
      ),
      'Bloqueada 5 min',
    ),
    '423 with no body': (
      (_) async => http.Response('', 423),
      'Cuenta bloqueada temporalmente por exceso de intentos fallidos',
    ),
    '502 HTML page': (
      (_) async => http.Response('<html>502</html>', 502),
      _unavailable,
    ),
    '503 with no body': ((_) async => http.Response('', 503), _unavailable),
    '403 with no body': (
      (_) async => http.Response('', 403),
      'Error de autenticación',
    ),
    'unreadable 200': (
      (_) async => http.Response('<html>ok</html>', 200),
      'Respuesta inválida del servidor',
    ),
    '200 without user': (
      (_) async => http.Response('{"accessToken":"a","refreshToken":"r"}', 200),
      'Respuesta inválida del servidor',
    ),
    'no connection': (
      (_) async => throw http.ClientException('refused'),
      _offline,
    ),
    // Changed on purpose (H44): server text is not shown for these.
    '500 with a JSON message': (
      (_) async => http.Response('{"message":"Internal server error"}', 500),
      _unavailable,
    ),
    '400 with a JSON message': (
      (_) async => http.Response('{"message":"user is required"}', 400),
      'Error de autenticación',
    ),
    '400 with a message list': (
      (_) async => http.Response('{"message":["email must be an email"]}', 400),
      'Error de autenticación',
    ),
  };

  for (final MapEntry(key: name, value: (backend, message)) in cases.entries) {
    test('login: $name', () async {
      final vm = await loginWith(backend);
      expect(vm.errorMessage, message);
    });
  }

  test('login: a local error never shows its internals', () async {
    final vm = await loginWith(
      (_) async => http.Response(_okBody, 200),
      sessions: _BrokenSessions(),
    );
    expect(vm.errorMessage, _unexpected);
  });

  test('demo login: a local error never shows its internals', () async {
    final vm = LoginViewModel(
      loginUseCase: LoginUseCase(HttpAuthRepository(), _BrokenSessions()),
      demoLoginUseCase: _FailingDemo(),
    );
    expect(await vm.demoLogin(), isFalse);
    expect(vm.errorMessage, _unexpected);
  });
}
