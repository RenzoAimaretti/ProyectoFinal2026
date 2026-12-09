import '../../domain/errors.dart';
import '../../domain/models/sync_queue_item.dart';
import '../../domain/repositories/access_token_refresher.dart';
import '../../domain/repositories/machine_activity_remote_repository.dart';
import '../../domain/repositories/session_repository.dart';
import '../../domain/services/sync_entity_handler.dart';
import '../models/machine_activity_mapper.dart';
import '../services/app_database.dart';

/// Concrete `MACHINE_ACTIVITY` handler (CUU08, H20).
///
/// Loads the activity from drift and pushes it with the session access token.
/// On 401 it refreshes the token and retries ONCE; a second 401 leaves the row
/// `FAILED` through [SyncPermanentException].
///
/// A row whose `operatorId` is missing or differs from the session user is
/// never pushed with this session's token (another user's row after a cleared
/// session that left the outbox behind).
class MachineActivitySyncHandler implements SyncEntityHandler {
  MachineActivitySyncHandler({
    required AppDatabase db,
    required MachineActivityRemoteRepository remoteRepository,
    required SessionRepository sessionRepository,
    required AccessTokenRefresher tokenRefresher,
  })  : _db = db,
        _remoteRepository = remoteRepository,
        _sessionRepository = sessionRepository,
        _tokenRefresher = tokenRefresher;

  final AppDatabase _db;
  final MachineActivityRemoteRepository _remoteRepository;
  final SessionRepository _sessionRepository;
  final AccessTokenRefresher _tokenRefresher;

  @override
  Future<void> handle(SyncQueueItem item) async {
    final row = await (_db.select(_db.machineActivities)
          ..where((t) => t.id.equals(item.entityId)))
        .getSingleOrNull();
    if (row == null) {
      throw SyncPermanentException(
        'Actividad de maquinaria ${item.entityId} no encontrada',
      );
    }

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
        'La actividad de maquinaria pertenece a otro usuario: no se envía con '
        'esta sesión',
      );
    }

    final activity = row.toDomain();

    try {
      await _remoteRepository.push(activity, token: token);
    } on SyncUnauthorizedException {
      final newToken = await _tokenRefresher.refreshAccessToken();
      try {
        await _remoteRepository.push(activity, token: newToken);
      } on SyncUnauthorizedException {
        throw const SyncPermanentException(
          'Sesión expirada: el token renovado fue rechazado',
        );
      }
    }
  }
}
