import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/auth/login_view_model.dart';
import 'package:mobile/domain/models/session.dart';
import 'package:mobile/domain/usecases/demo_login_usecase.dart';
import 'package:mobile/domain/usecases/login_usecase.dart';

/// Fake del caso de uso de login: aísla el ViewModel de la persistencia y del
/// HTTP, devolviendo una [Session] de dominio en memoria.
class FakeLoginUseCase implements LoginUseCase {
  bool shouldThrow = false;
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
      throw Exception('Usuario o contraseña incorrectos');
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
  @override
  Future<Session> execute() async {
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
    late LoginViewModel viewModel;

    setUp(() {
      fakeUseCase = FakeLoginUseCase();
      viewModel = LoginViewModel(
        loginUseCase: fakeUseCase,
        demoLoginUseCase: FakeDemoLoginUseCase(),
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
  });
}
