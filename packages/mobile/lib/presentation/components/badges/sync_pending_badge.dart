import 'dart:async';

import 'package:flutter/material.dart';

import '../../../core/theme/theme_context.dart';

/// Badge "pendientes de sincronización" (design §7).
///
/// Componente standalone y reutilizable: recibe un [Stream<int>] con la
/// cantidad de filas `PENDING` o `PROCESSING` en `SyncQueue` (la misma que
/// el aviso de logout) y no importa drift ni la base.
/// Cuando no hay pendientes no renderiza nada.
class SyncPendingBadge extends StatelessWidget {
  const SyncPendingBadge({super.key, required this.pendingCount});

  final Stream<int> pendingCount;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<int>(
      stream: pendingCount,
      builder: (context, snapshot) {
        final count = snapshot.data ?? 0;
        if (count <= 0) {
          return const SizedBox.shrink();
        }
        return PendingCountPill(count: count);
      },
    );
  }
}

/// The orange "N pendientes" pill, for a count already known (> 0).
class PendingCountPill extends StatelessWidget {
  const PendingCountPill({super.key, required this.count});

  final int count;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: context.palette.syncPending.container,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: context.palette.syncPending.color.withValues(alpha: 0.3),
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            Icons.sync_rounded,
            size: 14,
            color: context.palette.syncPending.color,
          ),
          const SizedBox(width: 4),
          Text(
            '$count pendiente${count == 1 ? '' : 's'}',
            style: context.textStyles.caption.copyWith(
              fontWeight: FontWeight.w600,
              color: context.palette.syncPending.color,
            ),
          ),
        ],
      ),
    );
  }
}
