import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../../core/config/api_config.dart';
import '../../domain/errors.dart';
import 'api_response_errors.dart';
import 'resilient_http_client.dart';

/// API service of the photos (R008, S8.1): `POST /receptions/{id}/photos` and
/// `POST /daily-reports/{id}/photos`.
///
/// Maps the HTTP outcome through [throwOnErrorStatus]; network errors are
/// [SyncRetriableException], and a timeout is [SyncRetryNextCycleException],
/// so a photo that gets no answer holds the queue for one try only.
///
/// A photo body is large (up to about 8 MB of base64 for a 6 MB photo), and
/// the idle timer of [ResilientHttpClient] starts when the request is sent, so
/// the upload of the body counts against it (A1). Photo requests therefore get
/// their own client with [uploadIdleTimeout] and [uploadTotalTimeout]; every
/// other request keeps the default timeouts.
class PhotoApiService {
  PhotoApiService({http.Client? client, String? baseUrl})
    : _ownsClient = client == null,
      _client =
          client ??
          ResilientHttpClient(
            idleTimeout: uploadIdleTimeout,
            totalTimeout: uploadTotalTimeout,
          ),
      _baseUrl = baseUrl ?? ApiConfig.baseUrl;

  /// How long a photo request may go without the response headers, counted
  /// from the send, so it includes uploading the body. 10 minutes uploads the
  /// largest body (about 8 MB) at about 110 kbps (EDGE/slow 3G), and a usual
  /// photo (1920 px, quality 80: well under 1 MB) even on GPRS. A stuck
  /// connection is still given up, and the row retried later.
  static const uploadIdleTimeout = Duration(minutes: 10);

  /// Cap of the whole photo request; above [uploadIdleTimeout] so a response
  /// whose headers arrive late still has time for its short body.
  static const uploadTotalTimeout = Duration(minutes: 15);

  final http.Client _client;
  final bool _ownsClient;
  final String _baseUrl;

  /// Posts [payload] to `/{parentPath}/{parentId}/photos`.
  Future<void> upload({
    required String token,
    required String parentPath,
    required String parentId,
    required Map<String, dynamic> payload,
  }) async {
    final url = Uri.parse(
      '$_baseUrl/$parentPath/${Uri.encodeComponent(parentId)}/photos',
    );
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
      // One try per cycle: a photo try may wait minutes (S8, A2).
      throw const SyncRetryNextCycleException(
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
