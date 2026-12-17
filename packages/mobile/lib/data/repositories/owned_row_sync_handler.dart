import '../../domain/errors.dart';
import '../../domain/models/session.dart';
import '../../domain/models/sync_queue_item.dart';
import '../../domain/repositories/access_token_refresher.dart';
import '../../domain/repositories/session_repository.dart';
import '../../domain/services/sync_entity_handler.dart';

/// Shared skeleton of the outbox handlers that push one locally captured row
/// with the session token (H48).
///
/// [handle] loads the row, checks there is a session, checks the row belongs
/// to the session user, and pushes it. On a 401 it refreshes the access token
/// once and retries. The outcomes are the same for every entity:
/// - a missing row, or a row of another user → [SyncPermanentException], so
///   the row ends `FAILED` and is never pushed with this session's token
///   (another user's row left in the outbox after a cleared session);
/// - no session token, or a session store that fails to read →
///   [SyncSessionUnavailableException], so the row stays `PENDING` until the
///   operator logs back in or the store answers again (H73);
/// - a 401 with the refreshed token → [SyncPermanentException];
/// - a failed refresh throws what the [AccessTokenRefresher] throws (a
///   rejected refresh is permanent, a network failure or a 5xx is retriable,
///   a session closed during the refresh is session-unavailable).
///
/// A subclass says how to load its row [R], who owns it and how to push it.
abstract class OwnedRowSyncHandler<R> implements SyncEntityHandler {
  OwnedRowSyncHandler({
    required SessionRepository sessionRepository,
    required AccessTokenRefresher tokenRefresher,
  }) : _sessionRepository = sessionRepository,
       _tokenRefresher = tokenRefresher;

  final SessionRepository _sessionRepository;
  final AccessTokenRefresher _tokenRefresher;

  /// The row behind [entityId], with whatever else it needs to be pushed, or
  /// null when it no longer exists.
  Future<R?> loadRow(String entityId);

  /// The user who captured [row]. A null owner never matches the session user.
  String? ownerOf(R row);

  /// Pushes [row] with [token]; a 401 surfaces as [SyncUnauthorizedException].
  Future<void> push(R row, String token);

  /// Why the row of [entityId] cannot be pushed: it no longer exists.
  String notFoundMessage(String entityId);

  /// Why the row cannot be pushed: it belongs to another user.
  String get foreignRowMessage;

  @override
  Future<void> handle(SyncQueueItem item) async {
    final row = await loadRow(item.entityId);
    if (row == null) {
      throw SyncPermanentException(notFoundMessage(item.entityId));
    }

    final Session? session;
    try {
      session = await _sessionRepository.current();
    } on Exception {
      // The session store failed (a secure storage platform error, a vault
      // timeout): like no session, the row stays PENDING and a later cycle
      // tries again, instead of the engine marking it FAILED (H73).
      throw const SyncSessionUnavailableException(
        'No se pudo leer la sesión para sincronizar',
      );
    }
    final token = session?.token ?? '';
    if (session == null || token.isEmpty) {
      throw const SyncSessionUnavailableException(
        'No hay sesión activa para sincronizar',
      );
    }
    if (ownerOf(row) != session.userId) {
      throw SyncPermanentException(foreignRowMessage);
    }

    try {
      await push(row, token);
    } on SyncUnauthorizedException {
      final newToken = await _tokenRefresher.refreshAccessToken();
      try {
        await push(row, newToken);
      } on SyncUnauthorizedException {
        throw const SyncPermanentException(
          'Sesión expirada: el token renovado fue rechazado',
        );
      }
    }
  }
}
