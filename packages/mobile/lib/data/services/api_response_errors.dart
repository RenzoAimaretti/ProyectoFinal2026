import 'dart:convert';

import 'package:http/http.dart' as http;

import '../../domain/errors.dart';

/// The one HTTP status → sync exception mapping of the API services (H48).
///
/// Does nothing for a 2xx. Otherwise:
/// - 401 → [SyncUnauthorizedException]: the caller refreshes the token once;
/// - 408 (request timeout) and 429 (rate limited) → [SyncRetriableException]:
///   both are transient, so the engine retries with backoff;
/// - any other 4xx → [SyncPermanentException]: the request itself is wrong;
/// - 5xx and anything else → [SyncRetriableException].
///
/// The exception carries the backend `message` when the body has one.
void throwOnErrorStatus(http.Response response) {
  final status = response.statusCode;
  if (status >= 200 && status < 300) return;

  final message = _messageOf(response);
  if (status == 401) throw SyncUnauthorizedException(message);
  if (status == 408 || status == 429) throw SyncRetriableException(message);
  if (status >= 400 && status < 500) throw SyncPermanentException(message);
  throw SyncRetriableException(message);
}

/// The `message` field of a JSON error body, or a generic text with the
/// status when the body is not JSON or has no message.
String _messageOf(http.Response response) {
  try {
    final data = jsonDecode(response.body);
    if (data is Map && data['message'] != null) {
      return data['message'].toString();
    }
  } catch (_) {
    // Non-JSON body: fall back to the generic message.
  }
  return 'Error del servidor (${response.statusCode})';
}
