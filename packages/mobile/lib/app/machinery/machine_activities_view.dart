import 'package:flutter/material.dart';

import '../../core/theme/theme_context.dart';
import '../../domain/models/enums.dart';
import '../../domain/models/machine_history_entry.dart';
import '../../presentation/components/badges/sync_rejected_badge.dart';
import '../../presentation/components/empty_state.dart';
import '../common/fab_clearance.dart';
import '../common/date_text.dart';
import '../sync/rejected_ids_builder.dart';
import 'machine_activities_view_model.dart';
import '../../presentation/components/cards/list_item_tile.dart';

/// Historial de actividades de maquinaria (CUU08).
///
/// Lista las [MachineHistoryEntry] vía `StreamBuilder` sobre el ViewModel.
/// Cada fila muestra el NOMBRE de la máquina (join D2), tipo y fecha.
class MachineActivitiesView extends StatelessWidget {
  const MachineActivitiesView({
    super.key,
    required this.viewModel,
    this.rejectedIds,
  });

  final MachineActivitiesViewModel viewModel;

  /// Ids of the records the server rejected, marked in the list (H59).
  final Stream<Set<String>>? rejectedIds;

  @override
  Widget build(BuildContext context) {
    // ListenableBuilder resuscribe el StreamBuilder cuando cambia la firma
    // activa (el ViewModel notifica y `history` devuelve un stream nuevo).
    return ListenableBuilder(
      listenable: viewModel,
      builder: (context, _) {
        return StreamBuilder<List<MachineHistoryEntry>>(
          stream: viewModel.history,
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting &&
                !snapshot.hasData) {
              return const Center(child: CircularProgressIndicator());
            }

            final activities = snapshot.data ?? const <MachineHistoryEntry>[];
            if (activities.isEmpty) {
              return const EmptyState(
                bottomInset: fabClearance,
                icon: Icons.agriculture_outlined,
                title: 'Aún no hay actividades de maquinaria',
                subtitle: 'Tocá el botón + para registrar una actividad.',
              );
            }

            return RejectedIdsBuilder(
              rejectedIds: rejectedIds,
              builder: (context, rejected) => ListView.separated(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, fabClearance),
                itemCount: activities.length,
                separatorBuilder: (_, __) => const SizedBox(height: 8),
                itemBuilder: (context, index) {
                  final activity = activities[index];
                  return _ActivityTile(
                    activity: activity,
                    rejected: rejected.contains(activity.id),
                  );
                },
              ),
            );
          },
        );
      },
    );
  }
}

/// Fila de una actividad: máquina (nombre), tipo y fecha.
class _ActivityTile extends StatelessWidget {
  const _ActivityTile({required this.activity, required this.rejected});

  final MachineHistoryEntry activity;

  /// The server rejected this record (H59).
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
          Icons.agriculture_outlined,
          size: 20,
          color: context.colorScheme.primary,
        ),
      ),
      title: Text(
        activity.machineName,
        style: context.textStyles.title.copyWith(
          fontWeight: FontWeight.w600,
          color: context.colorScheme.onSurface,
        ),
      ),
      subtitle: Text(
        '${activity.isTaskUsage ? 'Uso por tarea' : _typeLabel(activity.type!)} · ${formatDateText(activity.date)}',
        style: context.textStyles.caption.copyWith(
          color: context.colorScheme.onSurfaceVariant,
        ),
      ),
      trailing: rejected ? const RejectedRecordBadge() : null,
    );
  }

  static String _typeLabel(MachineActivityType type) {
    switch (type) {
      case MachineActivityType.fuel:
        return 'Combustible';
      case MachineActivityType.maintenance:
        return 'Mantenimiento';
      case MachineActivityType.repair:
        return 'Reparación';
      case MachineActivityType.fieldUsage:
        return 'Uso en campo';
    }
  }
}
