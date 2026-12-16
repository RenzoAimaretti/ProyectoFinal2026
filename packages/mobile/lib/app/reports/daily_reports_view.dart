import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../domain/models/daily_report_summary.dart';
import '../../domain/models/enums.dart';
import '../../presentation/components/badges/status_badge.dart';
import '../../presentation/components/badges/sync_rejected_badge.dart';
import '../../presentation/components/empty_state.dart';
import 'daily_reports_view_model.dart';
import '../../presentation/components/cards/list_item_tile.dart';
import '../sync/rejected_ids_builder.dart';

/// Bandeja de partes diarios (CUU05).
///
/// Lista los [DailyReportSummary] vía `StreamBuilder` sobre el ViewModel. El
/// lote y la labor se muestran por su NOMBRE resuelto (join D2), no por id.
class DailyReportsView extends StatelessWidget {
  const DailyReportsView({
    super.key,
    required this.viewModel,
    this.rejectedIds,
  });

  final DailyReportsViewModel viewModel;

  /// Ids of the records the server rejected, marked in the list (H59).
  final Stream<Set<String>>? rejectedIds;

  @override
  Widget build(BuildContext context) {
    // ListenableBuilder resuscribe el StreamBuilder cuando cambia la firma
    // activa (el ViewModel notifica y `summaries` devuelve un stream nuevo).
    return ListenableBuilder(
      listenable: viewModel,
      builder: (context, _) {
        return StreamBuilder<List<DailyReportSummary>>(
          stream: viewModel.summaries,
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting &&
                !snapshot.hasData) {
              return const Center(child: CircularProgressIndicator());
            }

            final reports = snapshot.data ?? const <DailyReportSummary>[];
            if (reports.isEmpty) {
              return const EmptyState(
                icon: Icons.assignment_outlined,
                title: 'Aún no hay partes diarios',
                subtitle: 'Tocá el botón + para cargar tu primer parte.',
              );
            }

            return RejectedIdsBuilder(
              rejectedIds: rejectedIds,
              builder: (context, rejected) => ListView.separated(
                padding: const EdgeInsets.all(16),
                itemCount: reports.length,
                separatorBuilder: (_, __) => const SizedBox(height: 8),
                itemBuilder: (context, index) => _DailyReportTile(
                  report: reports[index],
                  rejected: rejected.contains(reports[index].id),
                ),
              ),
            );
          },
        );
      },
    );
  }
}

/// Fila de un parte: lote + labor (nombres), fecha, hectáreas y estado.
class _DailyReportTile extends StatelessWidget {
  const _DailyReportTile({required this.report, required this.rejected});

  final DailyReportSummary report;

  /// The server rejected this record (H59): it never reached approval.
  final bool rejected;

  @override
  Widget build(BuildContext context) {
    return ListItemTile(
      leading: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: AppColors.primaryContainer,
          borderRadius: BorderRadius.circular(10),
        ),
        child: const Icon(
          Icons.landscape,
          size: 20,
          color: AppColors.primary,
        ),
      ),
      title: Text(
        '${report.lotName} · ${report.laborName}',
        style: const TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.w600,
          color: AppColors.onSurface,
        ),
      ),
      subtitle: Text(
        '${_formatDate(report.date)} · ${_formatHa(report.hectares)}',
        style: const TextStyle(
          fontSize: 12,
          color: AppColors.onSurfaceVariant,
        ),
      ),
      trailing: rejected
          ? const RejectedRecordBadge()
          : _statusBadge(report.status),
    );
  }

  StatusBadge _statusBadge(DailyReportStatus status) {
    switch (status) {
      case DailyReportStatus.APPROVED:
        return StatusBadge.fromType(StatusType.approved);
      case DailyReportStatus.REJECTED:
        return const StatusBadge(
          label: 'Rechazado',
          color: AppColors.offline,
          backgroundColor: AppColors.offlineBg,
          icon: Icons.cancel,
        );
      case DailyReportStatus.PENDING_APPROVAL:
        return StatusBadge.fromType(StatusType.pending);
    }
  }

  static String _formatDate(DateTime d) {
    final dd = d.day.toString().padLeft(2, '0');
    final mm = d.month.toString().padLeft(2, '0');
    return '$dd/$mm/${d.year}';
  }

  static String _formatHa(double value) {
    // 120.0 → "120 ha"; 12.5 → "12.5 ha".
    final text = value == value.roundToDouble()
        ? value.toStringAsFixed(0)
        : value.toString();
    return '$text ha';
  }
}
