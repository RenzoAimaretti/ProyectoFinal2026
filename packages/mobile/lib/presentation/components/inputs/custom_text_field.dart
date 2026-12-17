import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../../core/theme/theme_context.dart';

/// Input de texto estandarizado del Design System Agropecuario.
///
/// Soporta label, placeholder, íconos de prefijo/sufijo,
/// texto de error y modo password.
class CustomTextField extends StatelessWidget {
  const CustomTextField({
    super.key,
    required this.label,
    this.hint = '',
    this.controller,
    this.obscureText = false,
    this.enabled = true,
    this.readOnly = false,
    this.keyboardType,
    this.prefixIcon,
    this.suffixIcon,
    this.onSuffixTap,
    this.suffixTooltip,
    this.errorText,
    this.onChanged,
    this.onTap,
    this.maxLines = 1,
    this.autofocus = false,
    this.inputFormatters,
  });

  /// Etiqueta que aparece arriba del campo.
  final String label;

  /// Texto placeholder dentro del campo.
  final String hint;

  /// Controller para leer/escribir valor.
  final TextEditingController? controller;

  /// Si es true, oculta el texto (para passwords).
  final bool obscureText;

  /// Si es false, el campo aparece deshabilitado.
  final bool enabled;

  /// Si es true, solo lectura (no editable).
  final bool readOnly;

  /// Tipo de teclado virtual.
  final TextInputType? keyboardType;

  /// Ícono al inicio del campo.
  final IconData? prefixIcon;

  /// Ícono al final del campo.
  final IconData? suffixIcon;

  /// Acción del ícono final (por ejemplo, mostrar u ocultar la contraseña).
  /// Sin acción, el ícono es solo decorativo.
  final VoidCallback? onSuffixTap;

  /// Texto accesible del ícono final cuando tiene acción.
  final String? suffixTooltip;

  /// Mensaje de error que aparece debajo del campo.
  final String? errorText;

  /// Callback al cambiar el texto.
  final ValueChanged<String>? onChanged;

  /// Callback al tocar el campo (útil para DatePicker, etc).
  final VoidCallback? onTap;

  /// Número de líneas (1 = campo normal, >1 = textarea).
  final int maxLines;

  /// Autofocus al montar.
  final bool autofocus;

  /// Formateadores de entrada (máscaras, límites de longitud, filtros).
  final List<TextInputFormatter>? inputFormatters;

  /// The text the field shows, from the theme.
  static TextStyle _inputStyle(BuildContext context) =>
      context.textStyles.emphasis.copyWith(
        color: context.colorScheme.onSurface,
      );

  @override
  Widget build(BuildContext context) {
    final inputStyle = _inputStyle(context);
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

        // ── TextField ───────────────────────────────────────────────────
        TextField(
          controller: controller,
          obscureText: obscureText,
          enabled: enabled,
          readOnly: readOnly,
          keyboardType: keyboardType,
          onChanged: onChanged,
          onTap: onTap,
          maxLines: maxLines,
          autofocus: autofocus,
          inputFormatters: inputFormatters,
          style: inputStyle,
          decoration: InputDecoration(
            hintText: hint,
            prefixIcon: _buildPrefix(context, inputStyle),
            suffixIcon: _buildSuffix(context),
            errorText: errorText,
          ),
        ),
      ],
    );
  }

  /// The leading icon. The decorator centers it on the whole field, so in a
  /// multi-line field it is lifted to the first line, next to the hint (H15).
  Widget? _buildPrefix(BuildContext context, TextStyle inputStyle) {
    final icon = prefixIcon;
    if (icon == null) return null;
    final glyph = Icon(
      icon,
      size: 20,
      color: context.colorScheme.onSurfaceVariant,
    );
    if (maxLines <= 1) return glyph;

    // Same style the TextField uses, to know the height of one line.
    final style = Theme.of(context).textTheme.bodyLarge?.merge(inputStyle) ??
        inputStyle;
    final painter = TextPainter(
      text: TextSpan(text: ' ', style: style),
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
    )..layout();
    final lineHeight = painter.preferredLineHeight;
    painter.dispose();

    // Padding below the icon equal to the extra lines moves its center from
    // the middle of the field to the middle of the first line.
    return Padding(
      padding: EdgeInsets.only(bottom: lineHeight * (maxLines - 1)),
      child: glyph,
    );
  }

  Widget? _buildSuffix(BuildContext context) {
    final icon = suffixIcon;
    if (icon == null) return null;
    final glyph = Icon(
      icon,
      size: 20,
      color: context.colorScheme.onSurfaceVariant,
    );
    if (onSuffixTap == null) return glyph;
    return IconButton(
      icon: glyph,
      tooltip: suffixTooltip,
      onPressed: enabled ? onSuffixTap : null,
    );
  }
}
