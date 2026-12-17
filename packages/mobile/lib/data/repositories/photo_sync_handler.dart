import 'dart:io';

import 'package:drift/drift.dart';

import '../../domain/errors.dart';
import '../../domain/models/enums.dart';
import '../../domain/repositories/photo_remote_repository.dart';
import '../../domain/services/sync_entity_handler.dart';
import '../../domain/validation/photo_file_rule.dart';
import '../models/enum_converters.dart';
import '../services/app_database.dart';
import 'owned_row_sync_handler.dart';
import 'sync_queue_writer.dart';

/// A photo row with the operator of its parent record.
typedef PhotoRows = ({
  Photo photo,
  PhotoEntityType parentType,
  String? ownerId,
});

/// Concrete `PHOTO` handler (R008, S8.1, S8.2): uploads a stored photo of a
/// reception or a daily report.
///
/// Only CREATE rows are sent: `PHOTO`/DELETE rows stay `PENDING` without a
/// handler (deleting an uploaded photo is an open team decision). The photo
/// belongs to the operator of its parent (a null operator never matches);
/// session, ownership and refresh-on-401 follow [OwnedRowSyncHandler].
///
/// The file is read when the photo is pushed: a missing file, a file that is
/// not JPEG, PNG or WEBP, or one over 6 MB can never be sent, so each is a
/// [SyncPermanentException] with a message for the operator. Photos are queued
/// right after their parent, so the FIFO queue sends the parent first; when
/// the server rejected the parent, its photos are not uploaded and wait,
/// rejected, until Reintentar on the parent puts them back too.
class PhotoSyncHandler extends OwnedRowSyncHandler<PhotoRows>
    implements OperationScopedSyncHandler {
  PhotoSyncHandler({
    required AppDatabase db,
    required PhotoRemoteRepository remoteRepository,
    required super.sessionRepository,
    required super.tokenRefresher,
  }) : _db = db,
       _remoteRepository = remoteRepository;

  final AppDatabase _db;
  final PhotoRemoteRepository _remoteRepository;

  @override
  Set<SyncOperation> get operations => const {SyncOperation.CREATE};

  @override
  Future<PhotoRows?> loadRow(String entityId) async {
    final photo = await (_db.select(
      _db.photos,
    )..where((t) => t.id.equals(entityId))).getSingleOrNull();
    if (photo == null) return null;

    final parentType = photoEntityTypeFromText(photo.entityType);
    final parent = await _parentOf(parentType, photo.entityId);
    if (parent == null) {
      throw SyncPermanentException(
        'El registro de la foto $entityId ya no está en el dispositivo',
      );
    }
    return (photo: photo, parentType: parentType, ownerId: parent.operatorId);
  }

  /// The operator of the photo's parent record, or null when the record is
  /// gone.
  Future<({String? operatorId})?> _parentOf(
    PhotoEntityType type,
    String id,
  ) async {
    switch (type) {
      case PhotoEntityType.RECEPTION:
        final reception = await (_db.select(
          _db.receptions,
        )..where((t) => t.id.equals(id))).getSingleOrNull();
        return reception == null ? null : (operatorId: reception.operatorId);
      case PhotoEntityType.DAILY_REPORT:
        final report = await _db.dailyReportsDao.getById(id);
        return report == null ? null : (operatorId: report.operatorId);
    }
  }

  /// Whether the server rejected the photo's record: its queue row is
  /// `FAILED`.
  Future<bool> _parentRejected(PhotoEntityType type, String id) async {
    final entity = switch (type) {
      PhotoEntityType.RECEPTION => SyncEntity.reception,
      PhotoEntityType.DAILY_REPORT => SyncEntity.dailyReport,
    };
    final rejected = await (_db.select(_db.syncQueue)
          ..where(
            (t) =>
                t.entity.equals(entity) &
                t.entityId.equals(id) &
                t.status.equals('FAILED'),
          )
          ..limit(1))
        .getSingleOrNull();
    return rejected != null;
  }

  @override
  String? ownerOf(PhotoRows row) => row.ownerId;

  @override
  Future<void> push(PhotoRows row, String token) async {
    // Runs after the session and owner checks, so their messages come first.
    if (await _parentRejected(row.parentType, row.photo.entityId)) {
      // Uploading would only get a 404: the photo waits, rejected, and
      // Reintentar on its record sends it again after the record.
      throw SyncPermanentException(switch (row.parentType) {
        PhotoEntityType.RECEPTION => 'Se envía cuando se reenvíe su recepción',
        PhotoEntityType.DAILY_REPORT =>
          'Se envía cuando se reenvíe su parte diario',
      });
    }
    final bytes = await _readFile(row.photo.localPath);
    final format = detectPhotoFormat(bytes);
    if (format == null) {
      throw const SyncPermanentException(
        'La foto no es JPG, PNG o WEBP: no se puede enviar',
      );
    }
    if (bytes.length > maxPhotoBytes) {
      throw const SyncPermanentException(
        'La foto supera los 6 MB: no se puede enviar',
      );
    }
    await _remoteRepository.upload(
      PhotoUpload(
        photoId: row.photo.id,
        entityType: row.parentType,
        entityId: row.photo.entityId,
        orderIndex: row.photo.orderIndex,
        format: format,
        bytes: bytes,
      ),
      token: token,
    );
  }

  /// The bytes of the stored photo; a file that is gone or cannot be read is
  /// never going to be sent.
  Future<List<int>> _readFile(String path) async {
    try {
      return await File(path).readAsBytes();
    } on FileSystemException {
      throw const SyncPermanentException(
        'El archivo de la foto ya no está en el dispositivo',
      );
    }
  }

  @override
  String notFoundMessage(String entityId) => 'Foto $entityId no encontrada';

  @override
  String get foreignRowMessage =>
      'La foto pertenece a otro usuario: no se envía con esta sesión';
}
