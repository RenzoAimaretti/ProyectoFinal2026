import 'dart:async';

import 'package:flutter/material.dart';

import '../../../core/theme/theme_context.dart';

/// Red "N con error" badge for records the server rejected, shown next to
/// [SyncPendingBadge] with the same shape.
///
/// Standalone: it receives the count as a [Stream<int>] and renders nothing
/// at 0. Tapping it calls [onTap] (opens the rejected records list).
class SyncRejectedBadge extends StatelessWidget {
  const SyncRejectedBadge({
    super.key,
    required this.rejectedCount,
    required this.onTap,
  });

  final Stream<int> rejectedCount;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<int>(
      stream: rejectedCount,
      builder: (context, snapshot) {
        final count = snapshot.data ?? 0;
        if (count <= 0) {
          return const SizedBox.shrink();
        }
        return Padding(
          padding: const EdgeInsets.only(right: 4),
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(20),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              decoration: BoxDecoration(
                color: context.palette.syncFailed.container,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(
                  color: context.palette.syncFailed.color.withValues(
                    alpha: 0.3,
                  ),
                ),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.error_outline_rounded,
                    size: 14,
                    color: context.palette.syncFailed.color,
                  ),
                  const SizedBox(width: 4),
                  Text(
                    '$count con error',
                    style: context.textStyles.caption.copyWith(
                      fontWeight: FontWeight.w600,
                      color: context.palette.syncFailed.color,
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

/// Marks a record of a list that the server rejected (H59). Its name differs
/// from "Rechazado" (a supervisor's decision on the web) on purpose.
class RejectedRecordBadge extends StatelessWidget {
  const RejectedRecordBadge({super.key});

  static const label = 'Error de envío';

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: context.palette.syncFailed.container,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: context.palette.syncFailed.color.withValues(alpha: 0.3),
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            Icons.error_outline_rounded,
            size: 14,
            color: context.palette.syncFailed.color,
          ),
          const SizedBox(width: 4),
          Text(
            label,
            style: context.textStyles.caption.copyWith(
              fontWeight: FontWeight.w600,
              color: context.palette.syncFailed.color,
            ),
          ),
        ],
      ),
    );
  }
}
