import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/theme/theme_context.dart';
import '../../domain/models/rejected_sync_item.dart';
import '../../presentation/components/empty_state.dart';
import 'rejected_sync_view_model.dart';

/// "Envíos con error": records the server rejected, with its reason and two
/// actions per record. Reintentar puts it back in the queue; Descartar deletes
/// it from the device after a confirmation. The record is not edited here.
class RejectedSyncView extends StatefulWidget {
  const RejectedSyncView({super.key, required this.viewModel});

  final RejectedSyncViewModel viewModel;

  @override
  State<RejectedSyncView> createState() => _RejectedSyncViewState();
}

class _RejectedSyncViewState extends State<RejectedSyncView> {
  late final Stream<List<RejectedSyncItem>> _items = widget.viewModel.items;

  void _showMessage(String text) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));
  }

  Future<void> _retry(RejectedSyncItem item) async {
    await widget.viewModel.retry(item.queueId);
    if (mounted) _showMessage('Registro enviado de nuevo a la cola');
  }

  Future<void> _discard(RejectedSyncItem item) async {
    final kind = rejectedSyncKindLabel(item.kind);
    // Only daily reports and receptions carry photos (H60).
    final hasPhotos =
        item.kind == RejectedSyncKind.dailyReport ||
        item.kind == RejectedSyncKind.reception;
    final what = hasPhotos
        ? 'este registro ($kind) con sus fotos'
        : 'este registro ($kind)';
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Descartar registro'),
        content: Text(
          'Se borrará del dispositivo $what y no se enviará. '
          'No se puede deshacer.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancelar'),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            style: TextButton.styleFrom(
              foregroundColor: context.palette.danger.color,
            ),
            child: const Text('Descartar'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await widget.viewModel.discard(item.queueId);
    } catch (_) {
      // The transaction rolled back: the record is still listed.
      if (mounted) _showMessage('No se pudo descartar el registro');
      return;
    }
    if (mounted) _showMessage('Registro descartado');
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: context.colorScheme.surface,
      appBar: AppBar(title: const Text('Envíos con error')),
      body: StreamBuilder<List<RejectedSyncItem>>(
        stream: _items,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting &&
              !snapshot.hasData) {
            return const Center(child: CircularProgressIndicator());
          }
          final items = snapshot.data ?? const <RejectedSyncItem>[];
          if (items.isEmpty) {
            return const EmptyState(
              icon: Icons.cloud_done_outlined,
              title: 'No hay envíos con error',
              subtitle: 'Todo lo que cargaste llegó o está por enviarse.',
            );
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: items.length,
            separatorBuilder: (_, __) => const SizedBox(height: 8),
            itemBuilder: (context, index) {
              final item = items[index];
              return _RejectedSyncCard(
                item: item,
                onRetry: () => unawaited(_retry(item)),
                onDiscard: () => unawaited(_discard(item)),
              );
            },
          );
        },
      ),
    );
  }
}

/// One rejected record: kind, date when it has one, which record it is,
/// server message, actions.
class _RejectedSyncCard extends StatelessWidget {
  const _RejectedSyncCard({
    required this.item,
    required this.onRetry,
    required this.onDiscard,
  });

  final RejectedSyncItem item;
  final VoidCallback onRetry;
  final VoidCallback onDiscard;

  @override
  Widget build(BuildContext context) {
    final date = item.date;
    return Material(
      color: context.colorScheme.surfaceContainerLowest,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: context.colorScheme.outlineVariant),
      ),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 8, 4),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  Icons.error_outline_rounded,
                  size: 20,
                  color: context.palette.syncFailed.color,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    rejectedSyncKindLabel(item.kind),
                    style: context.textStyles.body.copyWith(
                      fontWeight: FontWeight.w600,
                      color: context.colorScheme.onSurface,
                    ),
                  ),
                ),
                if (date != null)
                  Text(
                    _formatDate(date),
                    style: context.textStyles.caption.copyWith(
                      color: context.colorScheme.onSurfaceVariant,
                    ),
                  ),
                const SizedBox(width: 6),
              ],
            ),
            if (item.detail != null) ...[
              const SizedBox(height: 4),
              // Which record it is, so two of the same kind differ (H59).
              Text(
                item.detail!,
                style: context.textStyles.label.copyWith(
                  fontWeight: FontWeight.w500,
                  color: context.colorScheme.onSurface,
                ),
              ),
            ],
            const SizedBox(height: 6),
            Text(
              item.message ?? 'El servidor rechazó el envío',
              style: context.textStyles.label.copyWith(
                color: context.palette.syncFailed.color,
              ),
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: onDiscard,
                  style: TextButton.styleFrom(
                    foregroundColor: context.palette.danger.color,
                  ),
                  child: const Text('Descartar'),
                ),
                TextButton(onPressed: onRetry, child: const Text('Reintentar')),
              ],
            ),
          ],
        ),
      ),
    );
  }

  static String _formatDate(DateTime d) {
    final dd = d.day.toString().padLeft(2, '0');
    final mm = d.month.toString().padLeft(2, '0');
    return '$dd/$mm/${d.year}';
  }
}
