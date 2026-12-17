import '../../domain/repositories/machine_activity_remote_repository.dart';
import '../models/machine_activity_mapper.dart';
import '../services/app_database.dart';
import 'owned_row_sync_handler.dart';

/// Concrete `MACHINE_ACTIVITY` handler (CUU08, H20).
///
/// Loads the activity from drift and pushes it with the session access token.
/// Session, ownership (the operator column is nullable, and a null operator
/// never matches the session user) and refresh-on-401 follow
/// [OwnedRowSyncHandler].
class MachineActivitySyncHandler extends OwnedRowSyncHandler<MachineActivity> {
  MachineActivitySyncHandler({
    required AppDatabase db,
    required MachineActivityRemoteRepository remoteRepository,
    required super.sessionRepository,
    required super.tokenRefresher,
  })  : _db = db,
        _remoteRepository = remoteRepository;

  final AppDatabase _db;
  final MachineActivityRemoteRepository _remoteRepository;

  @override
  Future<MachineActivity?> loadRow(String entityId) {
    return (_db.select(_db.machineActivities)
          ..where((t) => t.id.equals(entityId)))
        .getSingleOrNull();
  }

  @override
  String? ownerOf(MachineActivity row) => row.operatorId;

  @override
  Future<void> push(MachineActivity row, String token) =>
      _remoteRepository.push(row.toDomain(), token: token);

  @override
  String notFoundMessage(String entityId) =>
      'Actividad de maquinaria $entityId no encontrada';

  @override
  String get foreignRowMessage =>
      'La actividad de maquinaria pertenece a otro usuario: no se envía con '
      'esta sesión';
}
