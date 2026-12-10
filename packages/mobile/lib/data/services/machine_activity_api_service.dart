import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../../core/config/api_config.dart';
import '../../domain/errors.dart';
import 'resilient_http_client.dart';

/// API service of the machine activity (CUU08): `POST /machine-activities`.
///
/// Maps the HTTP outcome to the domain sync exceptions: 401 →
/// [SyncUnauthorizedException], other 4xx (including the 403 an operator gets
/// for a non-fuel activity) → [SyncPermanentException] with the backend
/// message, 5xx, network errors and timeouts → [SyncRetriableException].
class MachineActivityApiService {
  MachineActivityApiService({
    http.Client? client,
    String? baseUrl,
  })  : _client = client ?? ResilientHttpClient(),
        _baseUrl = baseUrl ?? ApiConfig.baseUrl;

  final http.Client _client;
  final String _baseUrl;

  Future<void> create({
    required String token,
    required Map<String, dynamic> payload,
  }) async {
    final url = Uri.parse('$_baseUrl/machine-activities');
    try {
      final response = await _client.post(
        url,
        headers: {
          'Content-Type': 'application/json; charset=UTF-8',
          'Authorization': 'Bearer $token',
        },
        body: jsonEncode(payload),
      );
      _throwOnError(response);
    } on DomainException {
      rethrow;
    } on TimeoutException {
      throw const SyncRetriableException(
        'El servidor no respondió a tiempo. Se reintentará.',
      );
    } catch (_) {
      throw const SyncRetriableException(
        'No se pudo conectar con el servidor. Verifique su conexión.',
      );
    }
  }

  void _throwOnError(http.Response response) {
    final status = response.statusCode;
    if (status >= 200 && status < 300) return;

    final message = _extractMessage(response);
    if (status == 401) {
      throw SyncUnauthorizedException(message);
    }
    if (status >= 400 && status < 500) {
      throw SyncPermanentException(message);
    }
    throw SyncRetriableException(message);
  }

  String _extractMessage(http.Response response) {
    try {
      final data = jsonDecode(response.body);
      if (data is Map && data['message'] != null) {
        return data['message'].toString();
      }
    } catch (_) {
      // Non-JSON body: fall back to a generic message.
    }
    return 'Error del servidor (${response.statusCode})';
  }
}
