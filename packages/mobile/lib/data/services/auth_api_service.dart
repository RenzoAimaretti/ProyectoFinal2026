import 'dart:convert';
import 'package:http/http.dart' as http;
import '../../core/config/api_config.dart';
import '../models/login_response_model.dart';
import 'resilient_http_client.dart';

/// A transport error of the auth endpoints. It stays in `data`: the auth
/// adapter translates it before it reaches the `AuthRepository` port (H47).
class AuthException implements Exception {
  const AuthException(this.message, [this.statusCode, this.serverMessage]);

  final String message;
  final int? statusCode;

  /// The `message` of the backend's JSON error body, when it sent one.
  final String? serverMessage;

  @override
  String toString() => message;
}

class AccountLockedException extends AuthException {
  const AccountLockedException(
    String message, {
    this.remainingSeconds,
    int? statusCode = 423,
    String? serverMessage,
  }) : super(message, statusCode, serverMessage);

  final int? remainingSeconds;
}

/// The request never got an answer (no network, timeout). It has no status.
class AuthConnectionException extends AuthException {
  const AuthConnectionException()
      : super('No se pudo conectar con el servidor. Verifique su conexión.');
}

/// Servicio API de autenticación que interactúa con los endpoints de NestJS.
class AuthApiService {
  AuthApiService({http.Client? client, String? baseUrl})
      : _ownsClient = client == null,
        _client = client ?? ResilientHttpClient(),
        _baseUrl = baseUrl ?? ApiConfig.baseUrl;

  final http.Client _client;
  final bool _ownsClient;
  final String _baseUrl;

  /// Ejecuta POST /auth/login
  Future<LoginResponseModel> login({
    required String email,
    required String password,
  }) async {
    final url = Uri.parse('$_baseUrl/auth/login');
    final http.Response response;
    try {
      response = await _client.post(
        url,
        headers: const {'Content-Type': 'application/json; charset=UTF-8'},
        body: jsonEncode({'email': email, 'password': password}),
      );
    } catch (_) {
      throw const AuthConnectionException();
    }

    // The status decides the error, not whether the body is JSON: a proxy
    // can answer a 5xx with an HTML page (H67).
    final jsonMap = _jsonMapFrom(response.body);
    final message = jsonMap?['message']?.toString();
    final status = response.statusCode;

    if (status == 200) {
      try {
        return LoginResponseModel.fromJson(jsonMap ?? const {});
      } catch (_) {
        throw const AuthException('Respuesta inválida del servidor');
      }
    } else if (status == 423) {
      throw AccountLockedException(
        message ??
            'Cuenta bloqueada temporalmente por exceso de intentos fallidos',
        remainingSeconds: switch (jsonMap?['remainingSeconds']) {
          final int seconds => seconds,
          _ => null,
        },
        serverMessage: message,
      );
    } else if (status == 401) {
      throw AuthException(
        message ?? 'Usuario o contraseña incorrectos',
        401,
        message,
      );
    } else if (status >= 500) {
      throw AuthException(
        message ??
            'El servidor no está disponible. Intente nuevamente más tarde.',
        status,
        message,
      );
    }
    throw AuthException(message ?? 'Error de autenticación', status, message);
  }

  /// Ejecuta POST /auth/refresh
  ///
  /// A rejection keeps its HTTP status in [AuthException.statusCode], so the
  /// caller can tell an invalid refresh token (4xx) from an outage. A network
  /// failure or an unreadable 200 body throws [AuthException] with no status.
  Future<Map<String, String>> refresh(String refreshToken) async {
    final url = Uri.parse('$_baseUrl/auth/refresh');
    final http.Response response;
    try {
      response = await _client.post(
        url,
        headers: const {'Content-Type': 'application/json; charset=UTF-8'},
        body: jsonEncode({'refreshToken': refreshToken}),
      );
    } catch (_) {
      throw const AuthConnectionException();
    }

    if (response.statusCode == 200) {
      try {
        final Map<String, dynamic> jsonMap = jsonDecode(response.body);
        return {
          'accessToken': jsonMap['accessToken'] as String,
          'refreshToken': jsonMap['refreshToken'] as String,
        };
      } catch (_) {
        throw const AuthException('Respuesta inválida al renovar el token');
      }
    }

    final serverMessage = _messageFrom(response.body);
    throw AuthException(
      serverMessage ?? 'Error al renovar token',
      response.statusCode,
      serverMessage,
    );
  }

  /// The `message` field of a JSON error body, or null when the body is not
  /// JSON (for example an HTML page from a proxy).
  String? _messageFrom(String body) =>
      _jsonMapFrom(body)?['message']?.toString();

  /// The body as a JSON object, or null when it is not one (for example an
  /// HTML page from a proxy).
  Map<String, dynamic>? _jsonMapFrom(String body) {
    try {
      final decoded = jsonDecode(body);
      if (decoded is Map<String, dynamic>) return decoded;
    } catch (_) {}
    return null;
  }

  /// Ejecuta POST /auth/logout
  Future<void> logout(String refreshToken) async {
    final url = Uri.parse('$_baseUrl/auth/logout');
    try {
      await _client.post(
        url,
        headers: const {'Content-Type': 'application/json; charset=UTF-8'},
        body: jsonEncode({'refreshToken': refreshToken}),
      );
    } catch (_) {
      // Silenciar errores durante logout
    }
  }

  /// Closes the HTTP client when this service created it. An injected client
  /// belongs to whoever passed it, so it is left open.
  void close() {
    if (_ownsClient) _client.close();
  }
}
