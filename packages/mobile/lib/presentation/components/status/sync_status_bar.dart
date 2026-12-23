import 'package:flutter/material.dart';

import '../../../core/theme/theme_context.dart';
import '../badges/sync_pending_badge.dart';
import '../badges/sync_rejected_badge.dart';

/// Main-screen status strip (vision §5.2.1, H17): whether the device is online
/// and what is left to sync.
///
/// Standalone: it receives the connectivity as a [Stream<bool>] (`true` =
/// online) and the counts as [Stream<int>]; it does not import drift or a
/// connectivity plugin. Without [online] it shows only the sync state.
class SyncStatusBar extends StatelessWidget {
  const SyncStatusBar({
    super.key,
    this.online,
    required this.pendingCount,
    required this.rejectedCount,
    required this.onRejectedTap,
  });

  /// Connectivity: `true` online, `false` offline. Nothing is shown for it
  /// until the first value arrives.
  final Stream<bool>? online;

  /// Records waiting to be sent (same count as the logout warning).
  final Stream<int> pendingCount;

  /// Records the server rejected.
  final Stream<int> rejectedCount;

  /// Opens the rejected records list.
  final VoidCallback onRejectedTap;

  @override
  Widget build(BuildContext context) {
    final onlineStream = online;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      child: StreamBuilder<int>(
        stream: rejectedCount,
        builder: (context, snapshot) {
          final rejected = snapshot.data;
          return Wrap(
            spacing: 8,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              if (onlineStream != null) _ConnectivityChip(online: onlineStream),
              _PendingState(
                pendingCount: pendingCount,
                // A rejected record did not reach the server (H86).
                nothingRejected: rejected == 0,
              ),
              if (rejected != null && rejected > 0)
                SyncRejectedBadge(count: rejected, onTap: onRejectedTap),
            ],
          );
        },
      ),
    );
  }
}

/// "En línea" / "Sin conexión" pill.
class _ConnectivityChip extends StatelessWidget {
  const _ConnectivityChip({required this.online});

  final Stream<bool> online;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<bool>(
      stream: online,
      builder: (context, snapshot) {
        final isOnline = snapshot.data;
        if (isOnline == null) return const SizedBox.shrink();
        final color = isOnline
            ? context.palette.online.color
            : context.palette.offline.color;
        return _Pill(
          color: color,
          background: isOnline
              ? context.palette.online.container
              : context.palette.offline.container,
          icon: isOnline ? Icons.cloud_done_rounded : Icons.cloud_off_rounded,
          label: isOnline ? 'En línea' : 'Sin conexión',
        );
      },
    );
  }
}

/// The pending badge, or a quiet "Todo sincronizado" when nothing is left and
/// the server rejected nothing.
class _PendingState extends StatelessWidget {
  const _PendingState({
    required this.pendingCount,
    required this.nothingRejected,
  });

  final Stream<int> pendingCount;
  final bool nothingRejected;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<int>(
      stream: pendingCount,
      builder: (context, snapshot) {
        final count = snapshot.data;
        if (count == null) return const SizedBox.shrink();
        if (count > 0) {
          return PendingCountPill(count: count);
        }
        if (!nothingRejected) return const SizedBox.shrink();
        return _Pill(
          color: context.palette.syncSynced.color,
          background: context.palette.syncSynced.container,
          icon: Icons.done_all_rounded,
          label: 'Todo sincronizado',
        );
      },
    );
  }
}

/// Same shape as the sync badges.
class _Pill extends StatelessWidget {
  const _Pill({
    required this.color,
    required this.background,
    required this.icon,
    required this.label,
  });

  final Color color;
  final Color background;
  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: color),
          const SizedBox(width: 4),
          Text(
            label,
            style: context.textStyles.caption.copyWith(
              fontWeight: FontWeight.w600,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}
