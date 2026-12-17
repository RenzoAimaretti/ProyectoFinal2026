import 'package:flutter/material.dart';

import '../../domain/errors.dart';

/// Shown when logging out fails (for example, clearing the local data): the
/// session stays open, so the operator can try again (H51).
const logoutFailedMessage = 'No se pudo cerrar la sesión. Intentá de nuevo.';

/// Cierra la sesión; si quedan registros sin sincronizar (pendientes o con
/// error), pide confirmar el descarte antes de salir (nunca se envían con otro
/// usuario).
class LogoutButton extends StatelessWidget {
  const LogoutButton({super.key, required this.onLogout});

  final Future<void> Function({required bool discardPending}) onLogout;

  Future<void> _logout(BuildContext context) async {
    try {
      await _confirmAndLogout(context);
    } catch (error, stackTrace) {
      debugPrint('Logout failed: $error\n$stackTrace');
      if (!context.mounted) return;
      ScaffoldMessenger.maybeOf(context)
        ?..hideCurrentSnackBar()
        ..showSnackBar(const SnackBar(content: Text(logoutFailedMessage)));
    }
  }

  Future<void> _confirmAndLogout(BuildContext context) async {
    try {
      await onLogout(discardPending: false);
    } on PendingSyncOnLogoutException catch (e) {
      if (!context.mounted) return;
      final discard = await showDialog<bool>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text('Datos sin sincronizar'),
          content: Text(_pendingMessage(e.pendingCount, e.rejectedCount)),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('Cancelar'),
            ),
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              style: TextButton.styleFrom(
                foregroundColor: Theme.of(dialogContext).colorScheme.error,
              ),
              child: const Text('Descartar y salir'),
            ),
          ],
        ),
      );
      if (discard == true) {
        await onLogout(discardPending: true);
      }
    }
  }

  /// Pending records (still in the queue, same count as the pending badge)
  /// and rejected ones (server error) are reported separately.
  static String _pendingMessage(int pending, int rejected) {
    final total = pending + rejected;
    final String what;
    if (rejected == 0) {
      what = pending == 1 ? '1 registro' : '$pending registros';
    } else if (pending == 0) {
      what = rejected == 1
          ? '1 registro con error'
          : '$rejected registros con error';
    } else {
      what =
          '$pending ${pending == 1 ? 'registro pendiente' : 'registros pendientes'}'
          ' y $rejected con error';
    }
    final consequence = total == 1
        ? 'se descartará y no se enviará'
        : 'se descartarán y no se enviarán';
    return 'Hay $what sin sincronizar. Si cierra la sesión ahora, $consequence.';
  }

  @override
  Widget build(BuildContext context) {
    return IconButton(
      icon: const Icon(Icons.logout_rounded),
      tooltip: 'Cerrar sesión',
      onPressed: () => _logout(context),
    );
  }
}
