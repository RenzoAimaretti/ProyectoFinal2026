import '../../domain/repositories/reception_remote_repository.dart';
import '../models/reception_mapper.dart';
import '../services/app_database.dart';
import 'owned_row_sync_handler.dart';

/// A reception row with its items.
typedef ReceptionRows = ({Reception reception, List<ReceptionItem> items});

/// Concrete `RECEPTION` handler (CUU06, H20).
///
/// Loads the reception and its items from drift and pushes them with the
/// session access token. Session, ownership (the operator column is nullable,
/// and a null operator never matches the session user) and refresh-on-401
/// follow [OwnedRowSyncHandler].
class ReceptionSyncHandler extends OwnedRowSyncHandler<ReceptionRows> {
  ReceptionSyncHandler({
    required AppDatabase db,
    required ReceptionRemoteRepository remoteRepository,
    required super.sessionRepository,
    required super.tokenRefresher,
  })  : _db = db,
        _remoteRepository = remoteRepository;

  final AppDatabase _db;
  final ReceptionRemoteRepository _remoteRepository;

  @override
  Future<ReceptionRows?> loadRow(String entityId) async {
    final reception = await (_db.select(_db.receptions)
          ..where((t) => t.id.equals(entityId)))
        .getSingleOrNull();
    if (reception == null) return null;
    final items = await (_db.select(_db.receptionItems)
          ..where((t) => t.receptionId.equals(entityId)))
        .get();
    return (reception: reception, items: items);
  }

  @override
  String? ownerOf(ReceptionRows row) => row.reception.operatorId;

  @override
  Future<void> push(ReceptionRows row, String token) {
    return _remoteRepository.push(
      row.reception.toDomain(),
      row.items.map((i) => i.toDomain()).toList(),
      token: token,
    );
  }

  @override
  String notFoundMessage(String entityId) => 'Recepción $entityId no encontrada';

  @override
  String get foreignRowMessage =>
      'La recepción pertenece a otro usuario: no se envía con esta sesión';
}
