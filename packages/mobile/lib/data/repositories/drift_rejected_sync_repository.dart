import 'dart:async';

import 'package:drift/drift.dart';

import '../../domain/models/enums.dart';
import '../../domain/models/rejected_sync_item.dart';
import '../../domain/repositories/rejected_sync_repository.dart';
import '../services/app_database.dart';
import 'sync_queue_writer.dart';

/// Drift implementation of [RejectedSyncRepository] over the `SyncQueue`
/// outbox and the tables of each queued record.
class DriftRejectedSyncRepository implements RejectedSyncRepository {
  DriftRejectedSyncRepository(this._db);

  final AppDatabase _db;

  @override
  Stream<List<RejectedSyncItem>> watchRejected() {
    return _db.syncQueueDao.watchFailed().asyncMap((rows) async {
      return [
        for (final row in rows)
          RejectedSyncItem(
            queueId: row.id,
            kind: _kindOf(row.entity),
            date: await _recordDate(row.entity, row.entityId),
            message: row.lastError,
          ),
      ];
    });
  }

  @override
  Stream<int> watchRejectedCount() => _db.syncQueueDao.watchFailedCount();

  @override
  Future<void> retry(String queueId) => _db.syncQueueDao.retryFailed(queueId);

  @override
  Future<List<String>> discard(String queueId) {
    return _db.transaction(() async {
      final row =
          await (_db.select(
                _db.syncQueue,
              )..where((t) => t.id.equals(queueId) & t.status.equals('FAILED')))
              .getSingleOrNull();
      if (row == null) return const <String>[];

      final photoPaths = <String>[];
      final id = row.entityId;
      switch (row.entity) {
        case SyncEntity.dailyReport:
          photoPaths.addAll(
            await _deletePhotos(PhotoEntityType.DAILY_REPORT, id),
          );
          await (_db.delete(
            _db.dailyReportItems,
          )..where((t) => t.dailyReportId.equals(id))).go();
          await (_db.delete(
            _db.dailyReports,
          )..where((t) => t.id.equals(id))).go();
        case SyncEntity.reception:
          photoPaths.addAll(await _deletePhotos(PhotoEntityType.RECEPTION, id));
          await (_db.delete(
            _db.receptionItems,
          )..where((t) => t.receptionId.equals(id))).go();
          await (_db.delete(
            _db.receptions,
          )..where((t) => t.id.equals(id))).go();
        case SyncEntity.machineUsage:
          await (_db.delete(
            _db.machineUsages,
          )..where((t) => t.id.equals(id))).go();
        case SyncEntity.machineActivity:
          await (_db.delete(
            _db.machineActivities,
          )..where((t) => t.id.equals(id))).go();
      }
      await (_db.delete(
        _db.syncQueue,
      )..where((t) => t.id.equals(queueId))).go();
      return photoPaths;
    });
  }

  /// Deletes the photo rows of a record and their `PHOTO` queue rows; returns
  /// the local paths of the deleted photos.
  Future<List<String>> _deletePhotos(
    PhotoEntityType entityType,
    String entityId,
  ) async {
    final photos =
        await (_db.select(_db.photos)..where(
              (t) =>
                  t.entityType.equals(entityType.name) &
                  t.entityId.equals(entityId),
            ))
            .get();
    if (photos.isEmpty) return const [];
    final photoIds = photos.map((p) => p.id).toList();
    await (_db.delete(_db.syncQueue)..where(
          (t) => t.entity.equals(SyncEntity.photo) & t.entityId.isIn(photoIds),
        ))
        .go();
    await (_db.delete(_db.photos)..where((t) => t.id.isIn(photoIds))).go();
    return photos.map((p) => p.localPath).toList();
  }

  static RejectedSyncKind _kindOf(String entity) => switch (entity) {
    SyncEntity.dailyReport => RejectedSyncKind.dailyReport,
    SyncEntity.machineUsage => RejectedSyncKind.machineUsage,
    SyncEntity.reception => RejectedSyncKind.reception,
    SyncEntity.machineActivity => RejectedSyncKind.machineActivity,
    _ => RejectedSyncKind.other,
  };

  /// Date of the queued record, or null when it has none or no longer exists.
  Future<DateTime?> _recordDate(String entity, String id) async {
    switch (entity) {
      case SyncEntity.dailyReport:
        final query = _db.select(_db.dailyReports)
          ..where((t) => t.id.equals(id));
        return (await query.getSingleOrNull())?.date;
      case SyncEntity.reception:
        final query = _db.select(_db.receptions)..where((t) => t.id.equals(id));
        return (await query.getSingleOrNull())?.date;
      case SyncEntity.machineUsage:
        final query = _db.select(_db.machineUsages)
          ..where((t) => t.id.equals(id));
        return (await query.getSingleOrNull())?.workDate;
      case SyncEntity.machineActivity:
        final query = _db.select(_db.machineActivities)
          ..where((t) => t.id.equals(id));
        return (await query.getSingleOrNull())?.date;
    }
    return null;
  }
}
