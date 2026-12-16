import 'dart:async';

import '../models/daily_report.dart';
import '../models/daily_report_summary.dart';
import '../models/enums.dart';

/// Persistencia de partes diarios (CUU05).
abstract class DailyReportRepository {
  /// Crea cabecera + ítems en una única transacción y devuelve el `id`
  /// generado para el parte. Equivale a [createWithPhotos] sin fotos.
  Future<String> create(DailyReport report, List<DailyReportItem> items);

  /// Creates the report, its items, its sync queue row and one photo row per
  /// already stored file in [photoPaths] (`orderIndex` = position, R008) in a
  /// single transaction, and returns the generated id. Either everything is
  /// saved or nothing is, so a failed save can be retried without leaving a
  /// duplicate (H40).
  Future<String> createWithPhotos(
    DailyReport report,
    List<DailyReportItem> items,
    List<String> photoPaths,
  );

  Stream<List<DailyReport>> watchPending();

  Stream<List<DailyReport>> watchByFilter({
    DailyReportStatus? status,
    DateTime? from,
    DateTime? to,
  });

  /// Partes diarios de una firma/razón social específica (multi-firma).
  Stream<List<DailyReport>> watchByCompany(String companyId);

  /// Partes diarios con `lotName`/`laborName` resueltos para listados (D2).
  /// `companyId == null` devuelve todas las firmas.
  Stream<List<DailyReportSummary>> watchSummaries({String? companyId});

  /// Aprobación/rechazo. `approvedBy` aplica a APPROVED; `rejectionReason` a
  /// REJECTED. `approvedAt` lo resuelve el adaptador.
  Future<void> updateStatus(
    String id,
    DailyReportStatus status, {
    String? rejectionReason,
    String? approvedBy,
  });
}
