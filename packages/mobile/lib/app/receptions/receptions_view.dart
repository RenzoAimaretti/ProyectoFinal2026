import 'package:flutter/material.dart';

import '../../core/theme/theme_context.dart';
import '../../domain/models/enums.dart';
import '../../domain/models/reception_summary.dart';
import '../../presentation/components/badges/status_badge.dart';
import '../../presentation/components/badges/sync_rejected_badge.dart';
import '../../presentation/components/empty_state.dart';
import 'receptions_view_model.dart';
import '../../presentation/components/cards/list_item_tile.dart';
import '../common/fab_clearance.dart';
import '../common/date_text.dart';
import '../sync/rejected_ids_builder.dart';

/// Bandeja de recepciones de insumos (CUU06), solo lectura.
///
/// Lista TODAS las recepciones (cualquier estado) vía `StreamBuilder` sobre el
/// ViewModel, mostrando el nombre del cliente y su estado (`StatusBadge`). Ya
/// no hay botón "Validar": la validación es responsabilidad del web.
class ReceptionsView extends StatelessWidget {
  const ReceptionsView({super.key, required this.viewModel, this.rejectedIds});

  final ReceptionsViewModel viewModel;

  /// Ids of the records the server rejected, marked in the list (H59).
  final Stream<Set<String>>? rejectedIds;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<ReceptionSummary>>(
      stream: viewModel.receptions,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting &&
            !snapshot.hasData) {
          return const Center(child: CircularProgressIndicator());
        }

        final receptions = snapshot.data ?? const <ReceptionSummary>[];
        if (receptions.isEmpty) {
          return const EmptyState(
            bottomInset: fabClearance,
            icon: Icons.inventory_2_outlined,
            title: 'Aún no hay recepciones',
            subtitle: 'Tocá el botón + para registrar una recepción.',
          );
        }

        return RejectedIdsBuilder(
          rejectedIds: rejectedIds,
          builder: (context, rejected) => ListView.separated(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, fabClearance),
            itemCount: receptions.length,
            separatorBuilder: (_, __) => const SizedBox(height: 8),
            itemBuilder: (context, index) => _ReceptionTile(
              reception: receptions[index],
              rejected: rejected.contains(receptions[index].id),
            ),
          ),
        );
      },
    );
  }
}

/// Fila de una recepción: nombre de cliente, fecha y estado.
class _ReceptionTile extends StatelessWidget {
  const _ReceptionTile({required this.reception, required this.rejected});

  final ReceptionSummary reception;

  /// The server rejected this record (H59): it never reached validation.
  final bool rejected;

  @override
  Widget build(BuildContext context) {
    return ListItemTile(
      leading: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: context.colorScheme.primaryContainer,
          borderRadius: BorderRadius.circular(10),
        ),
        child: Icon(
          Icons.inventory_2_outlined,
          size: 20,
          color: context.colorScheme.primary,
        ),
      ),
      title: Text(
        reception.clientName,
        style: context.textStyles.title.copyWith(
          fontWeight: FontWeight.w600,
          color: context.colorScheme.onSurface,
        ),
      ),
      subtitle: Text(
        formatDateText(reception.date),
        style: context.textStyles.caption.copyWith(
          color: context.colorScheme.onSurfaceVariant,
        ),
      ),
      trailing: rejected
          ? const RejectedRecordBadge()
          : _statusBadge(reception.status),
    );
  }

  StatusBadge _statusBadge(ReceptionStatus status) {
    switch (status) {
      case ReceptionStatus.validated:
        return StatusBadge(
          label: 'Validada',
          tone: (p) => p.approved,
          icon: Icons.check_circle,
        );
      case ReceptionStatus.rejected:
        return StatusBadge(
          label: 'Rechazada',
          tone: (p) => p.rejected,
          icon: Icons.cancel,
        );
      case ReceptionStatus.pendingValidation:
        return StatusBadge.fromType(StatusType.pending);
    }
  }
}
