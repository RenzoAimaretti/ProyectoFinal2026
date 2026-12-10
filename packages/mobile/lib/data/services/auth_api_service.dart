import 'dart:convert';
import 'package:http/http.dart' as http;
import '../../core/config/api_config.dart';
import '../models/login_response_model.dart';
import 'resilient_http_client.dart';

class AuthException implements Exception {
  const AuthException(this.message, [this.statusCode]);

  final String message;
  final int? statusCode;

  @override
  String toString() => message;
}

class AccountLockedException extends AuthException {
  const AccountLockedException(
    String message, {
    this.remainingSeconds,
    int? statusCode = 423,
  }) : super(message, statusCode);

  final int? remainingSeconds;
}

/// Servicio API de autenticación que interactúa con los endpoints de NestJS.
class AuthApiService {
  AuthApiService({http.Client? client, String? baseUrl})
      : _client = client ?? ResilientHttpClient(),
        _baseUrl = baseUrl ?? ApiConfig.baseUrl;

  final http.Client _client;
  final String _baseUrl;

  /// Ejecuta POST /auth/login
  Future<LoginResponseModel> login({
    required String email,
    required String password,
  }) async {
    final url = Uri.parse('$_baseUrl/auth/login');
    try {
      final response = await _client.post(
        url,
        headers: const {'Content-Type': 'application/json; charset=UTF-8'},
        body: jsonEncode({'email': email, 'password': password}),
      );

      final dynamic data = jsonDecode(response.body);
      final Map<String, dynamic> jsonMap =
          data is Map<String, dynamic> ? data : {};

      if (response.statusCode == 200) {
        return LoginResponseModel.fromJson(jsonMap);
      } else if (response.statusCode == 423) {
        final message = jsonMap['message']?.toString() ??
            'Cuenta bloqueada temporalmente por exceso de intentos fallidos';
        final remainingSeconds = jsonMap['remainingSeconds'] as int?;
        throw AccountLockedException(
          message,
          remainingSeconds: remainingSeconds,
        );
      } else if (response.statusCode == 401) {
        final message = jsonMap['message']?.toString() ??
            'Usuario o contraseña incorrectos';
        throw AuthException(message, 401);
      } else {
        final message =
            jsonMap['message']?.toString() ?? 'Error de autenticación';
        throw AuthException(message, response.statusCode);
      }
    } on AuthException {
      rethrow;
    } catch (e) {
      throw AuthException('No se pudo conectar con el servidor. Verifique su conexión.');
    }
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
      throw const AuthException(
        'No se pudo conectar con el servidor. Verifique su conexión.',
      );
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

    throw AuthException(
      _messageFrom(response.body) ?? 'Error al renovar token',
      response.statusCode,
    );
  }

  /// The `message` field of a JSON error body, or null when the body is not
  /// JSON (for example an HTML page from a proxy).
  String? _messageFrom(String body) {
    try {
      final decoded = jsonDecode(body);
      if (decoded is Map<String, dynamic>) return decoded['message']?.toString();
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
}
