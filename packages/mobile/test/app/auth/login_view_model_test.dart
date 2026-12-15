import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/auth/login_view_model.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/usecases/demo_login_usecase.dart';
import 'package:mobile/domain/usecases/login_usecase.dart';

/// Fake del caso de uso de login: aísla el ViewModel de la persistencia y del
/// HTTP, devolviendo una [Session] de dominio en memoria.
class FakeLoginUseCase implements LoginUseCase {
  bool shouldThrow = false;

  /// What the use case throws when [shouldThrow] is set.
  Object error = LoginFailedException(LoginFailure.invalidCredentials);
  String? lastEmail;
  String? lastPassword;

  @override
  Future<Session> execute({
    required String email,
    required String password,
  }) async {
    lastEmail = email;
    lastPassword = password;
    if (shouldThrow) {
      throw error;
    }
    return Session(
      userId: 'u-test',
      email: email,
      fullName: 'admin',
      role: 'ADMIN',
      token: 'test-access-token',
      companyId: 'eliggi',
      lastAccessedAt: DateTime(2026, 1, 1),
    );
  }
}

/// Fake del caso de uso de demo login (offline).
class FakeDemoLoginUseCase implements DemoLoginUseCase {
  Object? error;

  @override
  Future<Session> execute() async {
    if (error case final error?) throw error;
    return Session(
      userId: 'demo-operario',
      email: 'operario@demo.com',
      fullName: 'Operario Demo',
      role: 'OPERARIO',
      token: '',
      companyId: null,
      lastAccessedAt: DateTime(2026, 1, 1),
    );
  }
}

void main() {
  group('LoginViewModel Unit Tests', () {
    late FakeLoginUseCase fakeUseCase;
    late FakeDemoLoginUseCase fakeDemoUseCase;
    late LoginViewModel viewModel;

    setUp(() {
      fakeUseCase = FakeLoginUseCase();
      fakeDemoUseCase = FakeDemoLoginUseCase();
      viewModel = LoginViewModel(
        loginUseCase: fakeUseCase,
        demoLoginUseCase: fakeDemoUseCase,
      );
    });

    test('estado inicial del ViewModel debe ser correcto', () {
      expect(viewModel.email, isEmpty);
      expect(viewModel.password, isEmpty);
      expect(viewModel.isLoading, isFalse);
      expect(viewModel.obscurePassword, isTrue);
      expect(viewModel.errorMessage, isNull);
      expect(viewModel.isLoggedIn, isFalse);
    });

    test('setEmail y setPassword deben actualizar los campos', () {
      viewModel.setEmail('test@empresa.com');
      viewModel.setPassword('Password123!');

      expect(viewModel.email, 'test@empresa.com');
      expect(viewModel.password, 'Password123!');
    });

    test('toggleObscurePassword debe alternar la visibilidad', () {
      expect(viewModel.obscurePassword, isTrue);
      viewModel.toggleObscurePassword();
      expect(viewModel.obscurePassword, isFalse);
    });

    test('validateInputs debe marcar errores si email o contraseña están vacíos', () {
      final isValid = viewModel.validateInputs();

      expect(isValid, isFalse);
      expect(viewModel.emailError, 'El email es requerido');
      expect(viewModel.passwordError, 'La contraseña es requerida');
    });

    test('login exitoso debe actualizar isLoggedIn y session', () async {
      viewModel.setEmail('admin@firma.com');
      viewModel.setPassword('Password123!');

      final result = await viewModel.login();

      expect(result, isTrue);
      expect(viewModel.isLoggedIn, isTrue);
      expect(viewModel.session?.email, 'admin@firma.com');
      expect(viewModel.errorMessage, isNull);
      expect(fakeUseCase.lastEmail, 'admin@firma.com');
    });

    test('successful login does not keep the password in memory (H36)',
        () async {
      viewModel.setEmail('admin@firma.com');
      viewModel.setPassword('Password123!');

      await viewModel.login();

      expect(viewModel.password, isEmpty);
    });

    test('reset after logout clears credentials and session, so an empty form '
        'cannot log in as the previous user (H36)', () async {
      viewModel.setEmail('admin@firma.com');
      viewModel.setPassword('Password123!');
      viewModel.toggleObscurePassword();
      await viewModel.login();
      fakeUseCase.lastEmail = null;

      viewModel.reset();

      expect(viewModel.email, isEmpty);
      expect(viewModel.password, isEmpty);
      expect(viewModel.isLoggedIn, isFalse);
      expect(viewModel.session, isNull);
      expect(viewModel.errorMessage, isNull);
      expect(viewModel.isLoading, isFalse);
      expect(viewModel.obscurePassword, isTrue);

      final result = await viewModel.login();

      expect(result, isFalse);
      expect(fakeUseCase.lastEmail, isNull);
      expect(viewModel.emailError, 'El email es requerido');
    });

    test('login fallido debe setear errorMessage', () async {
      fakeUseCase.shouldThrow = true;
      viewModel.setEmail('admin@firma.com');
      viewModel.setPassword('Password123!');

      final result = await viewModel.login();

      expect(result, isFalse);
      expect(viewModel.isLoggedIn, isFalse);
      expect(viewModel.errorMessage, 'Usuario o contraseña incorrectos');
    });

    group('login error messages (H44)', () {
      Future<String?> messageFor(Object error) async {
        fakeUseCase
          ..shouldThrow = true
          ..error = error;
        viewModel.setEmail('admin@firma.com');
        viewModel.setPassword('Password123!');
        final result = await viewModel.login();
        expect(result, isFalse);
        expect(viewModel.isLoading, isFalse);
        return viewModel.errorMessage;
      }

      test('an unexpected error shows a generic message, never its text',
          () async {
        final message = await messageFor(
          StateError(
            'SqliteException(14): unable to open database file '
            '/data/user/0/com.agrolify/app.db',
          ),
        );

        expect(message, 'No se pudo iniciar sesión. Intente nuevamente.');
      });

      test('invalid credentials show the backend message', () async {
        expect(
          await messageFor(
            LoginFailedException(
              LoginFailure.invalidCredentials,
              serverMessage: 'Cuenta desactivada o inactiva',
            ),
          ),
          'Cuenta desactivada o inactiva',
        );
      });

      test('invalid credentials without a backend message', () async {
        expect(
          await messageFor(
            LoginFailedException(LoginFailure.invalidCredentials),
          ),
          'Usuario o contraseña incorrectos',
        );
      });

      test('a locked account shows the backend lockout text', () async {
        const lockout = 'Cuenta bloqueada temporalmente por exceso de intentos '
            'fallidos. Reintente en 15 minutos.';
        expect(
          await messageFor(
            LoginFailedException(
              LoginFailure.accountLocked,
              serverMessage: lockout,
              remainingSeconds: 900,
            ),
          ),
          lockout,
        );
      });

      test('a locked account without a backend message', () async {
        expect(
          await messageFor(LoginFailedException(LoginFailure.accountLocked)),
          'Cuenta bloqueada temporalmente por exceso de intentos fallidos',
        );
      });

      test('a server error says the server is down, not its own text',
          () async {
        expect(
          await messageFor(
            LoginFailedException(
              LoginFailure.serverUnavailable,
              serverMessage: 'Internal server error',
            ),
          ),
          'El servidor no está disponible. Intente nuevamente más tarde.',
        );
      });

      test('no connection', () async {
        expect(
          await messageFor(LoginFailedException(LoginFailure.noConnection)),
          'No se pudo conectar con el servidor. Verifique su conexión.',
        );
      });

      test('an unreadable answer', () async {
        expect(
          await messageFor(LoginFailedException(LoginFailure.invalidResponse)),
          'Respuesta inválida del servidor',
        );
      });

      test('another rejection does not echo the backend text', () async {
        expect(
          await messageFor(
            LoginFailedException(
              LoginFailure.rejected,
              serverMessage: '[email must be an email]',
            ),
          ),
          'Error de autenticación',
        );
      });

      test('an unexpected demo login error shows a generic message', () async {
        fakeDemoUseCase.error = StateError(
          'FileSystemException: /data/user/0/com.agrolify/app.db',
        );

        final result = await viewModel.demoLogin();

        expect(result, isFalse);
        expect(viewModel.isLoading, isFalse);
        expect(
          viewModel.errorMessage,
          'No se pudo iniciar sesión. Intente nuevamente.',
        );
      });
    });
  });
}
