import 'dart:async';

import 'package:uuid/uuid.dart';

import '../../domain/models/enums.dart';
import '../../domain/models/photo.dart' as domain;
import '../../domain/repositories/photo_repository.dart';
import '../models/enum_converters.dart';
import '../models/photo_mapper.dart';
import '../services/app_database.dart';
import '../sync/sync_queue_writer.dart';

/// Persistencia de fotos (transversal a CUU05/06) en drift.
class DriftPhotoRepository implements PhotoRepository {
  DriftPhotoRepository(this._db);

  final AppDatabase _db;

  @override
  Future<void> add(domain.Photo photo) {
    return _db.transaction(() => insertPhotoRow(db: _db, photo: photo));
  }

  @override
  Stream<List<domain.Photo>> watchByEntity(
    PhotoEntityType entityType,
    String entityId,
  ) {
    return _db.photosDao
        .watchByEntity(photoEntityTypeToText(entityType), entityId)
        .map((rows) => rows.map((r) => r.toDomain()).toList());
  }

  @override
  Future<int> countByEntity(PhotoEntityType entityType, String entityId) {
    return _db.photosDao.countByEntity(photoEntityTypeToText(entityType), entityId);
  }

  @override
  Future<void> delete(String id) {
    return _db.transaction(() async {
      await (_db.delete(_db.photos)..where((t) => t.id.equals(id))).go();
      await enqueueSync(
        db: _db,
        entity: SyncEntity.photo,
        entityId: id,
        operation: SyncOperation.delete,
      );
    });
  }
}

/// Inserts a photo row and its `PHOTO` sync queue row inside the transaction
/// already opened by the calling drift adapter (D9: entity + queue atomic).
/// Shared by [DriftPhotoRepository.add] and the adapters that save an entity
/// together with its photos (H40).
Future<void> insertPhotoRow({
  required AppDatabase db,
  required domain.Photo photo,
}) async {
  final id = photo.id ?? const Uuid().v4();
  await db.into(db.photos).insert(photo.fromDomain(id: id));
  await enqueueSync(db: db, entity: SyncEntity.photo, entityId: id);
}

/// Inserts one photo row per stored path in [localPaths] for the entity,
/// with `orderIndex` = position, inside the caller's transaction.
Future<void> insertPhotoRows({
  required AppDatabase db,
  required PhotoEntityType entityType,
  required String entityId,
  required List<String> localPaths,
}) async {
  for (var i = 0; i < localPaths.length; i++) {
    await insertPhotoRow(
      db: db,
      photo: domain.Photo(
        entityType: entityType,
        entityId: entityId,
        localPath: localPaths[i],
        orderIndex: i,
      ),
    );
  }
}
