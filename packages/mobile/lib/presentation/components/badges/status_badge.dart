import 'package:flutter/material.dart';
import '../../../core/theme/theme_context.dart';

/// Estados disponibles para el badge.
enum StatusType {
  approved('Aprobado', Icons.check_circle),
  pending('Pendiente', Icons.schedule),
  offline('Offline', Icons.cloud_off),
  online('Online', Icons.cloud_done);

  const StatusType(this.label, this.icon);

  final String label;
  final IconData icon;

  /// Its colors in the theme palette.
  StatusColors colorsIn(AppPalette palette) => switch (this) {
        StatusType.approved => palette.approved,
        StatusType.pending => palette.pending,
        StatusType.offline => palette.offline,
        StatusType.online => palette.online,
      };
}

/// Badge / Etiqueta de estado del Design System Agropecuario.
///
/// Muestra un pill con color de fondo atenuado, ícono y texto.
/// Se puede usar con `StatusType` o personalizar manualmente.
class StatusBadge extends StatelessWidget {
  const StatusBadge({
    super.key,
    this.label,
    this.tone,
    this.icon,
    this.statusType,
  });

  /// Construye un badge a partir de un [StatusType].
  factory StatusBadge.fromType(StatusType type) {
    return StatusBadge(
      statusType: type,
      label: type.label,
      icon: type.icon,
    );
  }

  final String? label;

  /// Picks the badge colors from the theme palette, for example
  /// `(p) => p.taskInProgress`.
  final StatusColors Function(AppPalette palette)? tone;
  final IconData? icon;
  final StatusType? statusType;

  String get _label => statusType?.label ?? label ?? '';
  IconData? get _icon => statusType?.icon ?? icon;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final colors = statusType?.colorsIn(palette) ?? tone?.call(palette);
    final color = colors?.color ?? context.colorScheme.onSurface;
    final background = colors?.container ?? palette.surfaceContainer;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: color.withValues(alpha: 0.3), width: 1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_icon != null) ...[
            Icon(_icon, size: 14, color: color),
            const SizedBox(width: 4),
          ],
          Text(
            _label,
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
