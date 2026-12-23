import 'dart:async';

import 'package:drift/drift.dart';

import '../../domain/models/enums.dart';
import '../../domain/models/rejected_sync_item.dart';
import '../../domain/repositories/rejected_sync_repository.dart';
import '../models/enum_converters.dart';
import '../services/app_database.dart';
import '../sync/sync_queue_writer.dart';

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
          await _item(row),
      ];
    });
  }

  @override
  Stream<int> watchRejectedCount() => _db.syncQueueDao.watchFailedCount();

  /// Puts the row back in the queue. For a reception or a daily report, its
  /// rejected photos go back too: they waited for it, and their queue rows
  /// come after it, so the FIFO queue still sends the record first.
  @override
  Future<void> retry(String queueId) {
    return _db.transaction(() async {
      final row =
          await (_db.select(
                _db.syncQueue,
              )..where((t) => t.id.equals(queueId) & t.status.equals('FAILED')))
              .getSingleOrNull();
      if (row == null) return;
      await _db.syncQueueDao.retryFailed(queueId);

      final photoType = switch (row.entity) {
        SyncEntity.reception => PhotoEntityType.reception,
        SyncEntity.dailyReport => PhotoEntityType.dailyReport,
        _ => null,
      };
      if (photoType == null) return;
      final photoIds = await (_db.selectOnly(_db.photos)
            ..addColumns([_db.photos.id])
            ..where(
              _db.photos.entityType.equals(photoEntityTypeToText(photoType)) &
                  _db.photos.entityId.equals(row.entityId),
            ))
          .map((r) => r.read(_db.photos.id)!)
          .get();
      if (photoIds.isEmpty) return;
      final failedPhotoRows = await (_db.select(_db.syncQueue)
            ..where(
              (t) =>
                  t.entity.equals(SyncEntity.photo) &
                  t.entityId.isIn(photoIds) &
                  t.status.equals('FAILED'),
            ))
          .get();
      for (final photoRow in failedPhotoRows) {
        await _db.syncQueueDao.retryFailed(photoRow.id);
      }
    });
  }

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
            await _deletePhotos(PhotoEntityType.dailyReport, id),
          );
          await (_db.delete(
            _db.dailyReportItems,
          )..where((t) => t.dailyReportId.equals(id))).go();
          await (_db.delete(
            _db.dailyReports,
          )..where((t) => t.id.equals(id))).go();
        case SyncEntity.reception:
          photoPaths.addAll(await _deletePhotos(PhotoEntityType.reception, id));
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
        case SyncEntity.photo:
          // Only this photo goes (S8.6); its record and other photos stay.
          photoPaths.addAll(await _deletePhotoRows([id]));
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
                  t.entityType.equals(photoEntityTypeToText(entityType)) &
                  t.entityId.equals(entityId),
            ))
            .get();
    return _deletePhotoRows([for (final photo in photos) photo.id]);
  }

  /// Deletes the photo rows [photoIds] and their `PHOTO` queue rows; returns
  /// the local paths of the photos that existed.
  Future<List<String>> _deletePhotoRows(List<String> photoIds) async {
    if (photoIds.isEmpty) return const [];
    final photos = await (_db.select(
      _db.photos,
    )..where((t) => t.id.isIn(photoIds))).get();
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

  Future<RejectedSyncItem> _item(SyncQueueEntry row) async {
    if (row.entity == SyncEntity.photo) return _photoItem(row);
    final (date, detail) = await _describe(row.entity, row.entityId);
    return RejectedSyncItem(
      queueId: row.id,
      kind: _kindOf(row.entity),
      recordId: row.entityId,
      date: date,
      detail: detail,
      message: row.lastError,
    );
  }

  /// A rejected photo (S8.6): labelled by the record it belongs to, with that
  /// record's date and description so the operator recognizes it. A photo
  /// whose row is gone is listed as another record.
  Future<RejectedSyncItem> _photoItem(SyncQueueEntry row) async {
    final photo = await (_db.select(
      _db.photos,
    )..where((t) => t.id.equals(row.entityId))).getSingleOrNull();
    // `entityType` holds the [PhotoEntityType] name.
    final (kind, parentEntity) = switch (photo?.entityType) {
      'RECEPTION' => (RejectedSyncKind.receptionPhoto, SyncEntity.reception),
      'DAILY_REPORT' => (
        RejectedSyncKind.dailyReportPhoto,
        SyncEntity.dailyReport,
      ),
      _ => (RejectedSyncKind.other, null),
    };
    final (date, detail) = parentEntity == null
        ? (null, null)
        : await _describe(parentEntity, photo!.entityId);
    return RejectedSyncItem(
      queueId: row.id,
      kind: kind,
      recordId: row.entityId,
      date: date,
      detail: detail,
      message: row.lastError,
    );
  }

  /// Date and a short description of the queued record (H59): what the
  /// operator recognizes it by. Both are null when the record no longer
  /// exists; a missing name is left out.
  Future<(DateTime?, String?)> _describe(String entity, String id) async {
    switch (entity) {
      case SyncEntity.dailyReport:
        final query = _db.select(_db.dailyReports)
          ..where((t) => t.id.equals(id));
        final report = await query.getSingleOrNull();
        if (report == null) return (null, null);
        return (
          report.date,
          _join([
            await _laborName(report.laborTypeId),
            await _lotName(report.lotId),
          ]),
        );
      case SyncEntity.reception:
        final query = _db.select(_db.receptions)..where((t) => t.id.equals(id));
        final reception = await query.getSingleOrNull();
        if (reception == null) return (null, null);
        final client = await (_db.select(
          _db.clients,
        )..where((t) => t.id.equals(reception.clientId))).getSingleOrNull();
        return (reception.date, client?.name);
      case SyncEntity.machineUsage:
        final query = _db.select(_db.machineUsages)
          ..where((t) => t.id.equals(id));
        final usage = await query.getSingleOrNull();
        if (usage == null) return (null, null);
        final task = await (_db.select(
          _db.tasks,
        )..where((t) => t.id.equals(usage.taskId))).getSingleOrNull();
        return (
          usage.workDate,
          _join([
            await _machineName(usage.machineId),
            if (task != null) await _laborName(task.laborTypeId),
            if (task != null) await _lotName(task.lotId),
          ]),
        );
      case SyncEntity.machineActivity:
        final query = _db.select(_db.machineActivities)
          ..where((t) => t.id.equals(id));
        final activity = await query.getSingleOrNull();
        if (activity == null) return (null, null);
        return (activity.date, await _machineName(activity.machineId));
    }
    return (null, null);
  }

  Future<String?> _machineName(String id) async => (await (_db.select(
    _db.machines,
  )..where((t) => t.id.equals(id))).getSingleOrNull())?.name;

  Future<String?> _laborName(String id) async => (await (_db.select(
    _db.laborTypes,
  )..where((t) => t.id.equals(id))).getSingleOrNull())?.name;

  Future<String?> _lotName(String id) async => (await (_db.select(
    _db.lots,
  )..where((t) => t.id.equals(id))).getSingleOrNull())?.name;

  /// "A · B · C" from the names found; null when there is none.
  static String? _join(List<String?> parts) {
    final names = [
      for (final part in parts)
        if (part != null && part.trim().isNotEmpty) part.trim(),
    ];
    return names.isEmpty ? null : names.join(' · ');
  }
}
