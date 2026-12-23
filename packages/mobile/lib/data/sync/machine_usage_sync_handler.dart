import '../../domain/repositories/machine_usage_remote_repository.dart';
import '../models/machine_usage_mapper.dart';
import '../services/app_database.dart';
import 'owned_row_sync_handler.dart';

/// Handler concreto de `MACHINE_USAGE` (T12, CUU08 R021).
///
/// Resuelve el uso desde drift y lo empuja con el **UUID local**, que el
/// backend usa para que un reintento no duplique horas. Session, ownership and
/// refresh-on-401 follow [OwnedRowSyncHandler].
class MachineUsageSyncHandler extends OwnedRowSyncHandler<MachineUsage> {
  MachineUsageSyncHandler({
    required AppDatabase db,
    required MachineUsageRemoteRepository remoteRepository,
    required super.sessionRepository,
    required super.tokenRefresher,
  })  : _db = db,
        _remoteRepository = remoteRepository;

  final AppDatabase _db;
  final MachineUsageRemoteRepository _remoteRepository;

  @override
  Future<MachineUsage?> loadRow(String entityId) =>
      _db.machineUsagesDao.getById(entityId);

  @override
  String? ownerOf(MachineUsage row) => row.operatorId;

  @override
  Future<void> push(MachineUsage row, String token) =>
      _remoteRepository.push(row.toDomain(), token: token);

  @override
  String notFoundMessage(String entityId) =>
      'Uso de maquinaria $entityId no encontrado';

  @override
  String get foreignRowMessage =>
      'El uso de maquinaria pertenece a otro usuario: no se envía con esta sesión';
}
