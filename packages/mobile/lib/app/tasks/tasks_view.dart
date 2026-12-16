import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../domain/models/enums.dart';
import '../../domain/models/task.dart';
import '../../presentation/components/badges/status_badge.dart';
import '../../presentation/components/empty_state.dart';
import 'tasks_view_model.dart';
import '../../presentation/components/cards/list_item_tile.dart';

/// Pestaña "Tareas" (CUU08, lista).
///
/// Lista las tareas asignadas al operario vía `StreamBuilder` sobre el
/// ViewModel. Tocar una tarea carga el parte diario sobre ella. Cargar sobre
/// una tarea NO asignada (A4) es el botón "+" del dashboard, que abre
/// [showTaskPickerSheet] (H14: una sola acción para eso).
class TasksView extends StatefulWidget {
  const TasksView({
    super.key,
    required this.viewModel,
    required this.operatorId,
    required this.onLoadTask,
  });

  final TasksViewModel viewModel;

  /// `userId` de la sesión activa (operario).
  final String operatorId;

  /// Callback al elegir una tarea: abre el parte diario.
  final ValueChanged<Task> onLoadTask;

  @override
  State<TasksView> createState() => _TasksViewState();
}

class _TasksViewState extends State<TasksView> {
  /// Opened once per operator, never in `build` (H52).
  late Stream<List<Task>> _assigned;

  @override
  void initState() {
    super.initState();
    _assigned = widget.viewModel.watchAssignedTo(widget.operatorId);
  }

  @override
  void didUpdateWidget(TasksView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.operatorId != widget.operatorId ||
        oldWidget.viewModel != widget.viewModel) {
      _assigned = widget.viewModel.watchAssignedTo(widget.operatorId);
    }
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<Task>>(
      stream: _assigned,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting &&
            !snapshot.hasData) {
          return const Center(child: CircularProgressIndicator());
        }

        final tasks = snapshot.data ?? const <Task>[];
        if (tasks.isEmpty) {
          return const EmptyState(
            icon: Icons.assignment_outlined,
            title: 'No tenés tareas asignadas',
            subtitle: 'Tocá el botón + para cargar un parte sobre cualquier '
                'tarea.',
          );
        }
        return ListView.separated(
          padding: const EdgeInsets.all(16),
          itemCount: tasks.length,
          separatorBuilder: (_, __) => const SizedBox(height: 8),
          itemBuilder: (context, index) {
            final task = tasks[index];
            return _TaskTile(task: task, onTap: () => widget.onLoadTask(task));
          },
        );
      },
    );
  }
}

/// Abre un selector modal con TODAS las tareas (A4). Al elegir una, cierra el
/// sheet e invoca [onSelected] con la tarea elegida.
Future<void> showTaskPickerSheet({
  required BuildContext context,
  required TasksViewModel viewModel,
  required ValueChanged<Task> onSelected,
}) {
  // Opened once for the sheet, not on each rebuild of its builder (H52).
  final allTasks = viewModel.watchAll();
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    builder: (sheetContext) {
      return SafeArea(
        child: SizedBox(
          height: MediaQuery.sizeOf(sheetContext).height * 0.7,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Padding(
                padding: EdgeInsets.fromLTRB(20, 16, 20, 8),
                child: Text(
                  'Seleccionar tarea',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: AppColors.onSurface,
                  ),
                ),
              ),
              Expanded(
                child: StreamBuilder<List<Task>>(
                  stream: allTasks,
                  builder: (context, snapshot) {
                    final tasks = snapshot.data ?? const <Task>[];
                    if (tasks.isEmpty) {
                      return const EmptyState(
                        icon: Icons.assignment_outlined,
                        title: 'No hay tareas disponibles',
                      );
                    }
                    return ListView.separated(
                      padding: const EdgeInsets.all(16),
                      itemCount: tasks.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (context, index) {
                        final task = tasks[index];
                        return _TaskTile(
                          task: task,
                          onTap: () {
                            Navigator.pop(sheetContext);
                            onSelected(task);
                          },
                        );
                      },
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      );
    },
  );
}

/// Fila de una tarea: qué es (labor, y el lote debajo) y su estado una sola
/// vez, en el badge (H10).
class _TaskTile extends StatelessWidget {
  const _TaskTile({required this.task, required this.onTap});

  final Task task;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final labor = task.laborTypeName?.trim() ?? '';
    final lot = task.lotName?.trim() ?? '';
    // Without a labor name the title falls back to "Labor · Lote" or a short
    // id (`displayLabel`), so the lot is not repeated below.
    final title = labor.isNotEmpty ? labor : task.displayLabel;
    final subtitle = labor.isNotEmpty && lot.isNotEmpty ? lot : null;
    return ListItemTile(
      leading: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: AppColors.primaryContainer,
          borderRadius: BorderRadius.circular(10),
        ),
        child: const Icon(
          Icons.assignment_outlined,
          size: 20,
          color: AppColors.primary,
        ),
      ),
      title: Text(
        title,
        style: const TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.w600,
          color: AppColors.onSurface,
        ),
      ),
      subtitle: subtitle == null
          ? null
          : Text(
              subtitle,
              style: const TextStyle(
                fontSize: 12,
                color: AppColors.onSurfaceVariant,
              ),
            ),
      trailing: _statusBadge(task.status),
      onTap: onTap,
    );
  }
}

/// Badge de estado para la fila de tarea.
StatusBadge _statusBadge(TaskStatus status) {
  switch (status) {
    case TaskStatus.PENDING:
      return StatusBadge.fromType(StatusType.pending);
    case TaskStatus.IN_PROGRESS:
      return const StatusBadge(
        label: 'En curso',
        color: AppColors.online,
        backgroundColor: AppColors.onlineBg,
        icon: Icons.play_arrow,
      );
    case TaskStatus.COMPLETED:
      return const StatusBadge(
        label: 'Completada',
        color: AppColors.approved,
        backgroundColor: AppColors.approvedBg,
        icon: Icons.check_circle,
      );
    case TaskStatus.CANCELLED:
      return const StatusBadge(
        label: 'Cancelada',
        color: AppColors.offline,
        backgroundColor: AppColors.offlineBg,
        icon: Icons.cancel,
      );
  }
}
