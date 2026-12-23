import '../../domain/errors.dart';
import '../../domain/models/auth_user.dart';
import '../../domain/models/session.dart';
import '../../domain/repositories/auth_repository.dart';
import '../models/login_response_model.dart';
import '../services/auth_api_service.dart';

/// Implementación HTTP del puerto [AuthRepository] (D10).
///
/// Extraída del antiguo `data/repositories/auth_repository.dart`; ahora el
/// contrato vive en `domain/repositories/auth_repository.dart` y esta clase es
/// solo un adaptador de salida que consume `AuthApiService`.
///
/// El refresh token se persiste en `Session` (Sprint 2): fuente única de verdad
/// SQLite, sin estado en memoria.
///
/// A failed login leaves as [LoginFailedException]: the transport's
/// [AuthException] never crosses the port (H47).
class HttpAuthRepository implements AuthRepository {
  HttpAuthRepository({AuthApiService? apiService})
      : _apiService = apiService ?? AuthApiService();

  final AuthApiService _apiService;

  @override
  Future<Session> login({
    required String email,
    required String password,
  }) async {
    final LoginResponseModel response;
    try {
      response = await _apiService.login(email: email, password: password);
    } on AuthException catch (e) {
      throw _toLoginFailure(e);
    }
    return _mapToSession(response);
  }

  @override
  Future<void> logout({String? refreshToken}) async {
    if (refreshToken != null && refreshToken.isNotEmpty) {
      await _apiService.logout(refreshToken);
    }
  }

  /// Transport error → domain error. The status decides the failure; a
  /// request with no answer has no status.
  LoginFailedException _toLoginFailure(AuthException error) {
    if (error is AccountLockedException) {
      return LoginFailedException(
        LoginFailure.accountLocked,
        serverMessage: error.serverMessage,
        remainingSeconds: error.remainingSeconds,
      );
    }
    if (error is AuthConnectionException) {
      return LoginFailedException(LoginFailure.noConnection);
    }
    final failure = switch (error.statusCode) {
      null => LoginFailure.invalidResponse,
      401 => LoginFailure.invalidCredentials,
      >= 500 => LoginFailure.serverUnavailable,
      _ => LoginFailure.rejected,
    };
    return LoginFailedException(failure, serverMessage: error.serverMessage);
  }

  Session _mapToSession(LoginResponseModel response) {
    final user = response.user;
    return Session(
      userId: user.id,
      email: user.email,
      fullName: _deriveFullName(user),
      role: user.role,
      token: response.accessToken,
      refreshToken: response.refreshToken,
      companyId: user.companyId,
      lastAccessedAt: DateTime.now(),
    );
  }

  /// El backend no envía `fullName` (`AuthUser` solo trae id/email/role/companyId),
  /// por lo que derivamos un nombre legible del prefijo del email (la parte
  /// anterior al '@' es el identificador habitual de los usuarios operarios).
  String _deriveFullName(AuthUser user) {
    final at = user.email.indexOf('@');
    return at > 0 ? user.email.substring(0, at) : user.email;
  }
}
