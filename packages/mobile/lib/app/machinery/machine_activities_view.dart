import 'package:flutter/material.dart';

import '../../core/theme/theme_context.dart';
import '../../domain/models/enums.dart';
import '../../domain/models/machine_history_entry.dart';
import '../../domain/models/maintenance_notice.dart';
import '../../presentation/components/badges/status_badge.dart';
import '../../presentation/components/badges/sync_rejected_badge.dart';
import '../../presentation/components/empty_state.dart';
import '../common/fab_clearance.dart';
import '../common/date_text.dart';
import '../common/decimal_format.dart';
import '../sync/rejected_ids_builder.dart';
import 'machine_activities_view_model.dart';
import '../../presentation/components/cards/list_item_tile.dart';

/// Maquinaria tab (CUU08): the machines that need maintenance (R021) and the
/// records of the last 30 days made on this phone.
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
    // The view model notifies when the active firm changes; the key then
    // builds a new body, which listens to the streams of that firm.
    return ListenableBuilder(
      listenable: viewModel,
      builder: (context, _) => _MachineryBody(
        key: ValueKey((viewModel, viewModel.companyId)),
        viewModel: viewModel,
        rejectedIds: rejectedIds,
      ),
    );
  }
}

class _MachineryBody extends StatefulWidget {
  const _MachineryBody({
    super.key,
    required this.viewModel,
    required this.rejectedIds,
  });

  final MachineActivitiesViewModel viewModel;
  final Stream<Set<String>>? rejectedIds;

  @override
  State<_MachineryBody> createState() => _MachineryBodyState();
}

class _MachineryBodyState extends State<_MachineryBody> {
  // Created once: each read of the getters is a new stream.
  late final _history = widget.viewModel.history;
  late final _notices = widget.viewModel.notices;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<MachineHistoryEntry>>(
      stream: _history,
      builder: (context, history) {
        if (history.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        final activities = history.data ?? const <MachineHistoryEntry>[];
        return StreamBuilder<List<MaintenanceNotice>>(
          stream: _notices,
          builder: (context, snapshot) {
            final notices = snapshot.data ?? const <MaintenanceNotice>[];
            if (activities.isEmpty && notices.isEmpty) {
              return const EmptyState(
                bottomInset: fabClearance,
                icon: Icons.agriculture_outlined,
                title: 'Sin actividades de maquinaria en los últimos 30 días',
                subtitle: 'Tocá el botón + para registrar una actividad.',
              );
            }
            return RejectedIdsBuilder(
              rejectedIds: widget.rejectedIds,
              builder: (context, rejected) =>
                  _list(notices, activities, rejected),
            );
          },
        );
      },
    );
  }

  Widget _list(
    List<MaintenanceNotice> notices,
    List<MachineHistoryEntry> activities,
    Set<String> rejected,
  ) {
    return CustomScrollView(
      slivers: [
        if (notices.isNotEmpty) ...[
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
            sliver: SliverToBoxAdapter(
              child: _SectionHeader(
                title: 'Mantenimiento',
                // Every counter comes from the same download.
                caption:
                    'Uso desde el último service. Actualizado el '
                    '${formatDateText(notices.first.updatedAt)}.',
              ),
            ),
          ),
          SliverPadding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            sliver: SliverList.separated(
              itemCount: notices.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (_, index) => _NoticeTile(notice: notices[index]),
            ),
          ),
        ],
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
          sliver: SliverToBoxAdapter(
            child: _SectionHeader(
              title: 'Registros recientes',
              // Older records still show up while the server lacks them.
              caption: activities.isEmpty
                  ? 'No cargaste actividades en los últimos 30 días.'
                  : 'Últimos 30 días y lo que falta enviar.',
            ),
          ),
        ),
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, fabClearance),
          sliver: SliverList.separated(
            itemCount: activities.length,
            separatorBuilder: (_, __) => const SizedBox(height: 8),
            itemBuilder: (_, index) {
              final activity = activities[index];
              return _ActivityTile(
                activity: activity,
                rejected: rejected.contains(activity.id),
              );
            },
          ),
        ),
      ],
    );
  }
}

class _SectionHeader extends StatelessWidget {
  const _SectionHeader({required this.title, required this.caption});

  final String title;
  final String caption;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Semantics(
          header: true,
          child: Text(
            title,
            style: context.textStyles.title.copyWith(
              color: context.colorScheme.onSurface,
            ),
          ),
        ),
        Text(
          caption,
          style: context.textStyles.caption.copyWith(
            color: context.colorScheme.onSurfaceVariant,
          ),
        ),
      ],
    );
  }
}

/// A machine at or near a maintenance limit. It is only a notice: the full
/// detail is in the web.
class _NoticeTile extends StatelessWidget {
  const _NoticeTile({required this.notice});

  final MaintenanceNotice notice;

  @override
  Widget build(BuildContext context) {
    StatusColors tone(AppPalette palette) =>
        notice.reached ? palette.danger : palette.warning;
    final colors = tone(context.palette);
    return ListItemTile(
      leading: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: colors.container,
          borderRadius: BorderRadius.circular(10),
        ),
        child: Icon(Icons.build_outlined, size: 20, color: colors.color),
      ),
      title: Text(
        notice.machineName,
        style: context.textStyles.title.copyWith(
          fontWeight: FontWeight.w600,
          color: context.colorScheme.onSurface,
        ),
      ),
      subtitle: Text(
        notice.limits.map(_limitText).join('\n'),
        style: context.textStyles.caption.copyWith(
          color: context.colorScheme.onSurfaceVariant,
        ),
      ),
      trailing: StatusBadge(
        label: notice.reached ? 'Alcanzado' : 'Próximo',
        tone: tone,
      ),
    );
  }

  static String _limitText(MaintenanceLimit limit) {
    final unit = switch (limit.unit) {
      UsageUnit.hours => 'h',
      UsageUnit.hectares => 'ha',
    };
    return '${formatDecimal(limit.used)} $unit de '
        '${formatDecimal(limit.limit)} $unit';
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
        return 'Mantenimiento preventivo';
      case MachineActivityType.repair:
        return 'Mantenimiento correctivo';
      case MachineActivityType.fieldUsage:
        return 'Uso en campo';
    }
  }
}
