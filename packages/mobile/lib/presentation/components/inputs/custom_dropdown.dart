import 'package:flutter/material.dart';
import '../../../core/theme/theme_context.dart';

/// Dropdown estandarizado del Design System Agropecuario.
///
/// Muestra un label arriba del campo, un trigger con el valor
/// seleccionado (o placeholder) y un ícono de expandir.
/// Funciona como wrapper de `DropdownButtonFormField` M3 con
/// estilo consistente con `CustomTextField`.
class CustomDropdown<T> extends StatelessWidget {
  const CustomDropdown({
    super.key,
    required this.label,
    required this.items,
    this.value,
    this.hint = 'Seleccionar...',
    this.compactHint = 'Elegir',
    this.onChanged,
    this.enabled = true,
    this.prefixIcon,
    this.errorText,
  });

  /// Etiqueta que aparece arriba del campo.
  final String label;

  /// Lista de opciones del dropdown.
  final List<DropdownMenuItem<T>> items;

  /// Valor actualmente seleccionado.
  final T? value;

  /// Texto placeholder cuando no hay selección.
  final String hint;

  /// Short placeholder for narrow fields (for example the "Unidad" column),
  /// where [hint] would be cut (H27).
  final String compactHint;

  /// Below this width the field uses [compactHint] and tighter padding.
  static const double compactWidth = 160;

  /// Callback al seleccionar un ítem.
  final ValueChanged<T?>? onChanged;

  /// Si es false, el campo aparece deshabilitado.
  final bool enabled;

  /// Ícono al inicio del trigger.
  final IconData? prefixIcon;

  /// Mensaje de error que aparece debajo del campo.
  final String? errorText;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        // ── Label ───────────────────────────────────────────────────────
        Text(
          label,
          style: context.textStyles.label.copyWith(
            fontWeight: FontWeight.w500,
            color: context.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: 6),

        // ── Dropdown ────────────────────────────────────────────────────
        LayoutBuilder(
          builder: (context, constraints) => _buildField(
            context,
            compact: constraints.maxWidth < compactWidth,
          ),
        ),
      ],
    );
  }

  Widget _buildField(BuildContext context, {required bool compact}) {
    return DropdownButtonFormField<T>(
      initialValue: value,
      items: items,
      // The hint scales down instead of being cut when the field is
      // narrower than the text.
      hint: FittedBox(
        fit: BoxFit.scaleDown,
        alignment: AlignmentDirectional.centerStart,
        child: Text(compact ? compactHint : hint, maxLines: 1),
      ),
      onChanged: enabled ? onChanged : null,
      isExpanded: true,
      icon: Icon(
        Icons.keyboard_arrow_down_rounded,
        color: context.colorScheme.onSurfaceVariant,
      ),
      style: context.textStyles.emphasis.copyWith(
        color: context.colorScheme.onSurface,
      ),
      decoration: InputDecoration(
        filled: true,
        fillColor: enabled
            ? context.palette.surfaceContainer
            : context.palette.surfaceContainerHigh,
        prefixIcon: prefixIcon != null
            ? Icon(
                prefixIcon,
                size: 20,
                color: context.colorScheme.onSurfaceVariant,
              )
            : null,
        contentPadding: EdgeInsets.symmetric(
          horizontal: compact ? 10 : 16,
          vertical: 14,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: context.colorScheme.outline),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: context.colorScheme.outlineVariant),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(
            color: context.colorScheme.primary,
            width: 2,
          ),
        ),
        disabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: context.colorScheme.outlineVariant),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: context.colorScheme.error),
        ),
        errorText: errorText,
      ),
      dropdownColor: context.colorScheme.surfaceContainerLowest,
    );
  }
}
