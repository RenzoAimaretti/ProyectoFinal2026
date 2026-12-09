import 'package:flutter/foundation.dart';
import '../../domain/models/session.dart';
import '../../domain/usecases/demo_login_usecase.dart';
import '../../domain/usecases/login_usecase.dart';

class LoginViewModel extends ChangeNotifier {
  LoginViewModel({
    required LoginUseCase loginUseCase,
    required DemoLoginUseCase demoLoginUseCase,
  })  : _loginUseCase = loginUseCase,
        _demoLoginUseCase = demoLoginUseCase;

  final LoginUseCase _loginUseCase;
  final DemoLoginUseCase _demoLoginUseCase;

  String _email = '';
  String get email => _email;

  String _password = '';
  String get password => _password;

  bool _isLoading = false;
  bool get isLoading => _isLoading;

  bool _obscurePassword = true;
  bool get obscurePassword => _obscurePassword;

  String? _errorMessage;
  String? get errorMessage => _errorMessage;

  String? _emailError;
  String? get emailError => _emailError;

  String? _passwordError;
  String? get passwordError => _passwordError;

  bool _isLoggedIn = false;
  bool get isLoggedIn => _isLoggedIn;

  Session? _session;
  Session? get session => _session;

  void setEmail(String value) {
    _email = value.trim();
    if (_emailError != null) {
      _emailError = null;
      notifyListeners();
    }
  }

  void setPassword(String value) {
    _password = value;
    if (_passwordError != null) {
      _passwordError = null;
      notifyListeners();
    }
  }

  void toggleObscurePassword() {
    _obscurePassword = !_obscurePassword;
    notifyListeners();
  }

  bool validateInputs() {
    bool isValid = true;
    _emailError = null;
    _passwordError = null;
    _errorMessage = null;

    if (_email.isEmpty) {
      _emailError = 'El email es requerido';
      isValid = false;
    } else if (!_email.contains('@') || !_email.contains('.')) {
      _emailError = 'Ingrese un email válido';
      isValid = false;
    }

    if (_password.isEmpty) {
      _passwordError = 'La contraseña es requerida';
      isValid = false;
    } else if (_password.length < 6) {
      _passwordError = 'La contraseña debe tener al menos 6 caracteres';
      isValid = false;
    }

    notifyListeners();
    return isValid;
  }

  Future<bool> login() async {
    if (!validateInputs()) {
      return false;
    }

    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final session = await _loginUseCase.execute(
        email: _email,
        password: _password,
      );

      _session = session;
      _isLoggedIn = true;
      _isLoading = false;
      // The password is only needed for the request: never keep it in memory.
      _password = '';
      notifyListeners();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      _isLoading = false;
      notifyListeners();
      return false;
    }
  }

  /// Back to the initial state. Called on logout: this view model lives for
  /// the whole app, and the login fields render empty, so any credential left
  /// here would log the next person in as the previous user.
  void reset() {
    _email = '';
    _password = '';
    _isLoading = false;
    _obscurePassword = true;
    _errorMessage = null;
    _emailError = null;
    _passwordError = null;
    _isLoggedIn = false;
    _session = null;
    notifyListeners();
  }

  /// CUU00 (modo demo): login offline sin backend, para desarrollo/demos.
  ///
  /// Crea la sesión de operario vía [DemoLoginUseCase] y dispara el mismo flujo
  /// de éxito que el login remoto.
  Future<bool> demoLogin() async {
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final session = await _demoLoginUseCase.execute();

      _session = session;
      _isLoggedIn = true;
      _isLoading = false;
      notifyListeners();
      return true;
    } catch (e) {
      _errorMessage = e.toString().replaceAll('Exception: ', '');
      _isLoading = false;
      notifyListeners();
      return false;
    }
  }
}
