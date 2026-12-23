import 'package:flutter/material.dart';
import '../../core/theme/theme_context.dart';
import 'buttons/primary_button.dart';

/// Estado vacío reutilizable del Design System Agropecuario.
///
/// Ícono grande en círculo gris + título + subtítulo opcional y un
/// botón de acción opcional. Se usa para listas/pantallas sin datos
/// (partes, recepciones, maquinaria, etc.).
class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.icon,
    required this.title,
    this.subtitle,
    this.actionLabel,
    this.onAction,
    this.bottomInset = 0,
  });

  /// Ícono grande que se muestra atenuado.
  final IconData icon;

  final String title;
  final String? subtitle;

  /// Etiqueta del botón de acción (si se omite, no se muestra el botón).
  final String? actionLabel;
  final VoidCallback? onAction;

  /// Room left free at the bottom, for a screen with a floating button (H87).
  final double bottomInset;

  /// Free height the icon needs to fit with large text; with less it is
  /// dropped so the text comes first.
  static const double _minHeightForIcon = 250;

  @override
  Widget build(BuildContext context) {
    // Centered when there is room; scrolls instead of overflowing on short
    // surfaces (phone landscape, small windows) (H69).
    return LayoutBuilder(
      builder: (context, constraints) => SingleChildScrollView(
        child: ConstrainedBox(
          constraints: BoxConstraints(
            minWidth: constraints.hasBoundedWidth ? constraints.maxWidth : 0,
            minHeight: constraints.hasBoundedHeight ? constraints.maxHeight : 0,
          ),
          child: Padding(
            padding: EdgeInsets.only(bottom: bottomInset),
            child: Center(
              child: _content(
                context,
                showIcon:
                    constraints.maxHeight - bottomInset >= _minHeightForIcon,
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _content(BuildContext context, {required bool showIcon}) {
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (showIcon) ...[
            Container(
              width: 96,
              height: 96,
              decoration: BoxDecoration(
                color: context.palette.surfaceContainer,
                shape: BoxShape.circle,
              ),
              child: Icon(icon, size: 48, color: context.colorScheme.outline),
            ),
            const SizedBox(height: 16),
          ],
          Text(
            title,
            textAlign: TextAlign.center,
            style: context.textStyles.title.copyWith(
              fontWeight: FontWeight.w600,
              color: context.colorScheme.onSurface,
            ),
          ),
          if (subtitle != null) ...[
            const SizedBox(height: 8),
            Text(
              subtitle!,
              textAlign: TextAlign.center,
              style: context.textStyles.label.copyWith(
                color: context.colorScheme.onSurfaceVariant,
              ),
            ),
          ],
          if (actionLabel != null && onAction != null) ...[
            const SizedBox(height: 20),
            PrimaryButton(
              label: actionLabel!,
              onPressed: onAction,
              isFullWidth: true,
            ),
          ],
        ],
      ),
    );
  }
}
