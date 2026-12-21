import 'dart:async';

import 'package:drift/drift.dart';
import 'package:uuid/uuid.dart';

import '../../domain/models/daily_report.dart' as domain;
import '../../domain/models/daily_report_summary.dart';
import '../../domain/models/enums.dart';
import '../../domain/repositories/daily_report_repository.dart';
import '../models/daily_report_mapper.dart';
import '../models/daily_report_summary_mapper.dart';
import '../models/enum_converters.dart';
import '../services/app_database.dart';
import '../sync/sync_queue_writer.dart';
import 'drift_photo_repository.dart';

/// Persistencia de partes diarios (CUU05) en drift.
class DriftDailyReportRepository implements DailyReportRepository {
  DriftDailyReportRepository(this._db);

  final AppDatabase _db;

  @override
  Future<String> create(
    domain.DailyReport report,
    List<domain.DailyReportItem> items,
  ) =>
      createWithPhotos(report, items, const []);

  @override
  Future<String> createWithPhotos(
    domain.DailyReport report,
    List<domain.DailyReportItem> items,
    List<String> photoPaths,
  ) {
    return _db.transaction(() async {
      final id = report.id ?? const Uuid().v4();
      await _db.into(_db.dailyReports).insert(report.fromDomain(id: id));

      for (final item in items) {
        await _db.into(_db.dailyReportItems).insert(item.fromDomain(id));
      }

      await enqueueSync(
        db: _db,
        entity: SyncEntity.dailyReport,
        entityId: id,
      );
      // Photos are queued after their report, as when they were added one by
      // one after it (FIFO sync).
      await insertPhotoRows(
        db: _db,
        entityType: PhotoEntityType.dailyReport,
        entityId: id,
        localPaths: photoPaths,
      );
      return id;
    });
  }


  @override
  Stream<List<domain.DailyReport>> watchByFilter({
    DailyReportStatus? status,
    DateTime? from,
    DateTime? to,
  }) {
    final statusText =
        status == null ? null : dailyReportStatusToText(status);
    return _db.dailyReportsDao
        .watchByFilter(status: statusText, from: from, to: to)
        .map((rows) => rows.map((r) => r.toDomain()).toList());
  }

  @override
  Stream<List<domain.DailyReport>> watchByCompany(String companyId) {
    return _db.dailyReportsDao
        .watchByCompany(companyId)
        .map((rows) => rows.map((r) => r.toDomain()).toList());
  }

  @override
  Stream<List<DailyReportSummary>> watchSummaries({String? companyId}) {
    return _db.dailyReportsDao
        .watchSummaries(companyId: companyId)
        .map((rows) => rows.map((r) => r.toDomain()).toList());
  }

  @override
  Future<void> updateStatus(
    String id,
    DailyReportStatus status, {
    String? rejectionReason,
    String? approvedBy,
  }) {
    final now = DateTime.now();
    return (_db.update(_db.dailyReports)..where((t) => t.id.equals(id))).write(
          DailyReportsCompanion(
            status: Value(dailyReportStatusToText(status)),
            rejectionReason: Value(rejectionReason),
            approvedBy: Value(approvedBy),
            approvedAt:
                Value(status == DailyReportStatus.approved ? now : null),
            updatedAt: Value(now),
          ),
        );
  }
}
