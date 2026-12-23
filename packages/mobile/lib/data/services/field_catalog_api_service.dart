import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../../core/config/api_config.dart';
import '../../domain/errors.dart';
import '../../domain/models/field_catalog.dart';
import '../../domain/repositories/field_catalog_remote_repository.dart';
import '../models/field_catalog_decoder.dart';
import 'api_response_errors.dart';
import 'resilient_http_client.dart';

/// Servicio API del catálogo de campo (`GET /catalog/field`).
///
/// La respuesta es una foto autoritativa que la caché local reconcilia, así que
/// una respuesta sin alguna colección se rechaza en lugar de interpretarse como
/// "vacía" (eso borraría datos locales).
class FieldCatalogApiService implements FieldCatalogRemoteRepository {
  FieldCatalogApiService({http.Client? client, String? baseUrl})
      : _ownsClient = client == null,
        _client = client ?? ResilientHttpClient(),
        _baseUrl = baseUrl ?? ApiConfig.baseUrl;

  final http.Client _client;
  final bool _ownsClient;
  final String _baseUrl;

  @override
  Future<FieldCatalog> fetch({required String token}) async {
    final url = Uri.parse('$_baseUrl/catalog/field');
    try {
      final response = await _client.get(
        url,
        headers: {
          'Content-Type': 'application/json; charset=UTF-8',
          'Authorization': 'Bearer $token',
        },
      );
      throwOnErrorStatus(response);
      // Decoding runs on a background isolate (H52); a malformed body still
      // ends up as a retriable error below, as before.
      final catalog = await compute(decodeFieldCatalog, response.body);
      if (catalog == null) {
        throw const SyncPermanentException('Catálogo inválido del servidor');
      }
      return catalog;
    } on DomainException {
      rethrow;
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
