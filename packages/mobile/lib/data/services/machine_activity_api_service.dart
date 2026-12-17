import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../../core/config/api_config.dart';
import '../../domain/errors.dart';
import 'api_response_errors.dart';
import 'resilient_http_client.dart';

/// API service of the machine activity (CUU08): `POST /machine-activities`.
///
/// Maps the HTTP outcome through [throwOnErrorStatus] (the 403 an operator
/// gets for a non-fuel activity is [SyncPermanentException] with the backend
/// message); network errors and timeouts are [SyncRetriableException].
class MachineActivityApiService {
  MachineActivityApiService({
    http.Client? client,
    String? baseUrl,
  })  : _ownsClient = client == null,
        _client = client ?? ResilientHttpClient(),
        _baseUrl = baseUrl ?? ApiConfig.baseUrl;

  final http.Client _client;
  final bool _ownsClient;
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
      throwOnErrorStatus(response);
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

  /// Closes the HTTP client when this service created it. An injected client
  /// belongs to whoever passed it, so it is left open.
  void close() {
    if (_ownsClient) _client.close();
  }
}
