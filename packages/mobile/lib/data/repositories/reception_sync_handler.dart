import '../../domain/errors.dart';
import '../../domain/models/sync_queue_item.dart';
import '../../domain/repositories/access_token_refresher.dart';
import '../../domain/repositories/reception_remote_repository.dart';
import '../../domain/repositories/session_repository.dart';
import '../../domain/services/sync_entity_handler.dart';
import '../models/reception_mapper.dart';
import '../services/app_database.dart';

/// Concrete `RECEPTION` handler (CUU06, H20).
///
/// Loads the reception and its items from drift and pushes them with the
/// session access token. On 401 it refreshes the token and retries ONCE; a
/// second 401 leaves the row `FAILED` through [SyncPermanentException].
///
/// A row whose `operatorId` is missing or differs from the session user is
/// never pushed with this session's token (another user's row after a cleared
/// session that left the outbox behind).
class ReceptionSyncHandler implements SyncEntityHandler {
  ReceptionSyncHandler({
    required AppDatabase db,
    required ReceptionRemoteRepository remoteRepository,
    required SessionRepository sessionRepository,
    required AccessTokenRefresher tokenRefresher,
  })  : _db = db,
        _remoteRepository = remoteRepository,
        _sessionRepository = sessionRepository,
        _tokenRefresher = tokenRefresher;

  final AppDatabase _db;
  final ReceptionRemoteRepository _remoteRepository;
  final SessionRepository _sessionRepository;
  final AccessTokenRefresher _tokenRefresher;

  @override
  Future<void> handle(SyncQueueItem item) async {
    final row = await (_db.select(_db.receptions)
          ..where((t) => t.id.equals(item.entityId)))
        .getSingleOrNull();
    if (row == null) {
      throw SyncPermanentException('Recepción ${item.entityId} no encontrada');
    }
    final itemRows = await (_db.select(_db.receptionItems)
          ..where((t) => t.receptionId.equals(item.entityId)))
        .get();

    final session = await _sessionRepository.current();
    final token = session?.token ?? '';
    if (token.isEmpty) {
      throw const SyncSessionUnavailableException(
        'No hay sesión activa para sincronizar',
      );
    }
    // A null operator (pre-v7 row with no session to backfill from) never
    // matches the session user either.
    if (row.operatorId != session!.userId) {
      throw const SyncPermanentException(
        'La recepción pertenece a otro usuario: no se envía con esta sesión',
      );
    }

    final reception = row.toDomain();
    final items = itemRows.map((i) => i.toDomain()).toList();

    try {
      await _remoteRepository.push(reception, items, token: token);
    } on SyncUnauthorizedException {
      final newToken = await _tokenRefresher.refreshAccessToken();
      try {
        await _remoteRepository.push(reception, items, token: newToken);
      } on SyncUnauthorizedException {
        throw const SyncPermanentException(
          'Sesión expirada: el token renovado fue rechazado',
        );
      }
    }
  }
}
