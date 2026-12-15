import 'package:flutter/material.dart';

/// Asks before leaving a form that holds data not saved yet.
///
/// Covers the app bar back arrow and the system back button or gesture. A
/// pop the page makes itself with `Navigator.pop` (for example after saving)
/// is not intercepted, so a saved form still closes at once. While
/// [isSaving], back does nothing at all.
class UnsavedChangesGuard extends StatelessWidget {
  const UnsavedChangesGuard({
    super.key,
    required this.hasUnsavedChanges,
    this.isSaving = false,
    required this.child,
  });

  /// Whether a save is running: back is blocked, with no dialog, so the save
  /// is never abandoned half-way (H51). The page still closes itself with
  /// `Navigator.pop` once the save ends.
  final bool isSaving;

  /// Whether leaving now would lose data the operator entered.
  final bool hasUnsavedChanges;

  final Widget child;

  Future<void> _confirmLeave(BuildContext context) async {
    final discard = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('¿Descartar los datos cargados?'),
        content: const Text('Todavía no se guardaron y se van a perder.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Seguir editando'),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            style: TextButton.styleFrom(
              foregroundColor: Theme.of(dialogContext).colorScheme.error,
            ),
            child: const Text('Descartar'),
          ),
        ],
      ),
    );
    if (discard == true && context.mounted) {
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    return PopScope<Object?>(
      canPop: !hasUnsavedChanges && !isSaving,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop || isSaving) return;
        _confirmLeave(context);
      },
      child: child,
    );
  }
}
