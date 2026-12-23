import 'package:flutter/material.dart';

import '../../../core/theme/theme_context.dart';

/// Ítem de lista con fondo de superficie, borde redondeado y padding estándar.
///
/// Pinta sobre su propio [Material] recortado. Un [ListTile] con `tileColor`
/// pinta en el `Material` ancestro (el del Scaffold), y el scroll no lo
/// recorta: al desplazar la lista, los fondos quedan dibujados encima de lo que
/// está por arriba (tarjetas, botones).
///
/// On a narrow screen with large text [trailing] goes below the subtitle, so
/// it does not squeeze the title until its words break (H85).
class ListItemTile extends StatelessWidget {
  const ListItemTile({
    super.key,
    this.leading,
    required this.title,
    this.subtitle,
    this.trailing,
    this.onTap,
  });

  final Widget? leading;
  final Widget title;
  final Widget? subtitle;
  final Widget? trailing;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final trailing = this.trailing;
    final trailingBelow = trailing != null &&
        MediaQuery.sizeOf(context).width < 400 &&
        MediaQuery.textScalerOf(context).scale(10) > 11.5;
    return Material(
      color: context.colorScheme.surfaceContainerLowest,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: context.colorScheme.outlineVariant),
      ),
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
        leading: leading,
        title: title,
        subtitle: trailingBelow
            ? Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (subtitle != null) subtitle!,
                  const SizedBox(height: 6),
                  trailing,
                ],
              )
            : subtitle,
        trailing: trailingBelow ? null : trailing,
        onTap: onTap,
      ),
    );
  }
}
