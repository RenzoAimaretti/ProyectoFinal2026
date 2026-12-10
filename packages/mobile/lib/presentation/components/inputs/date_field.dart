import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'custom_text_field.dart';

/// Formatea la entrada del usuario con máscara `DD/MM/AAAA`.
///
/// El usuario tipea solo dígitos y los separadores `/` se insertan solos.
/// Acepta hasta 8 dígitos (`DDMMAAAA`) y elimina cualquier caracter no
/// numérico que se pegue o ingrese.
///
/// While the user is deleting, no trailing separator is re-inserted, and
/// deleting only a separator also deletes the digit before it, so repeated
/// backspaces always reach an empty field (H21).
class DateMaskFormatter extends TextInputFormatter {
  const DateMaskFormatter();

  static const int _maxDigits = 8;

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final isDeleting = newValue.text.length < oldValue.text.length;
    var digits = _digitsOf(newValue.text);
    var cursorDigits = _digitsOf(
      newValue.text.substring(0, _cursorOffset(newValue)),
    ).length;

    // Only a separator was removed: take the digit before it with it,
    // otherwise the mask would put the separator right back.
    if (isDeleting &&
        digits == _digitsOf(oldValue.text) &&
        cursorDigits > 0) {
      digits = digits.substring(0, cursorDigits - 1) +
          digits.substring(cursorDigits);
      cursorDigits--;
    }

    if (digits.length > _maxDigits) {
      digits = digits.substring(0, _maxDigits);
    }
    if (cursorDigits > digits.length) {
      cursorDigits = digits.length;
    }

    final text = _mask(digits, trailingSeparator: !isDeleting);
    final offset = cursorDigits == digits.length
        ? text.length
        : _offsetAfterDigits(text, cursorDigits);
    return TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: offset),
    );
  }

  static String _digitsOf(String text) => text.replaceAll(RegExp(r'\D'), '');

  static int _cursorOffset(TextEditingValue value) {
    final offset = value.selection.end;
    if (offset < 0 || offset > value.text.length) return value.text.length;
    return offset;
  }

  /// Builds `DD/MM/AAAA` from [digits]. A trailing separator is appended
  /// after the day or month only while typing forward.
  static String _mask(String digits, {required bool trailingSeparator}) {
    final buffer = StringBuffer();
    for (var i = 0; i < digits.length; i++) {
      if (i == 2 || i == 4) buffer.write('/');
      buffer.write(digits[i]);
    }
    if (trailingSeparator && (digits.length == 2 || digits.length == 4)) {
      buffer.write('/');
    }
    return buffer.toString();
  }

  /// Offset in [text] right after its [count]-th digit (0 = start).
  static int _offsetAfterDigits(String text, int count) {
    if (count == 0) return 0;
    var seen = 0;
    for (var i = 0; i < text.length; i++) {
      if (text.codeUnitAt(i) != 0x2F) seen++;
      if (seen == count) return i + 1;
    }
    return text.length;
  }
}

/// Earliest year a date field accepts, typed or picked from the calendar.
const int minDateYear = 2000;

/// Mensaje de error estándar para fechas inválidas.
const String fechaInvalidaMensaje = 'Ingresá una fecha válida (DD/MM/AAAA).';

/// Verifica que [value] tenga el formato `DD/MM/AAAA` con día 1-31 y mes 1-12.
///
/// Además valida la cantidad de días según el mes (incluye años bisiestos),
/// por lo que rechaza fechas como `31/02/AAAA` o `30/02/AAAA`.
///
/// The year must be plausible: from [minDateYear] to next year (H21). Future
/// dates within that range are left to each form's own rule (C1).
bool isValidDate(String value) {
  final match = RegExp(r'^(\d{2})/(\d{2})/(\d{4})$').firstMatch(value.trim());
  if (match == null) {
    return false;
  }

  final day = int.parse(match.group(1)!);
  final month = int.parse(match.group(2)!);
  final year = int.parse(match.group(3)!);

  if (year < minDateYear || year > DateTime.now().year + 1) {
    return false;
  }
  if (month < 1 || month > 12) {
    return false;
  }
  if (day < 1) {
    return false;
  }

  const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  final maxDay = (month == 2 && _isLeapYear(year)) ? 29 : daysInMonth[month - 1];
  return day <= maxDay;
}

/// Devuelve el mensaje de error si [value] no es una fecha válida, o null.
String? dateValidationMessage(String value) =>
    isValidDate(value) ? null : fechaInvalidaMensaje;

bool _isLeapYear(int year) =>
    (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;

/// Campo de fecha reutilizable con máscara `DD/MM/AAAA`.
///
/// Envuelve [CustomTextField] para mantener el estilo del Design System.
/// El teclado es numérico y la máscara inserta los `/` automáticamente.
///
/// When [showPicker] is true (default), the calendar icon is a button that
/// opens [showDatePicker]; the chosen date fills the field and fires
/// [onChanged], exactly as if it had been typed.
class DateField extends StatefulWidget {
  const DateField({
    super.key,
    this.label = 'Fecha',
    this.hint = 'DD/MM/AAAA',
    this.controller,
    this.errorText,
    this.onChanged,
    this.prefixIcon = Icons.calendar_today_outlined,
    this.enabled = true,
    this.readOnly = false,
    this.showPicker = true,
    this.firstDate,
    this.lastDate,
  });

  /// Etiqueta que aparece arriba del campo.
  final String label;

  /// Texto placeholder dentro del campo.
  final String hint;

  /// Controller para leer/escribir el valor con máscara.
  final TextEditingController? controller;

  /// Mensaje de error que aparece debajo del campo.
  final String? errorText;

  /// Callback al cambiar el texto (también al elegir una fecha del calendario).
  final ValueChanged<String>? onChanged;

  /// Ícono del campo. With [showPicker] it is shown as the trailing button
  /// that opens the calendar; otherwise it is a leading decorative icon.
  final IconData? prefixIcon;

  /// Si es false, el campo aparece deshabilitado.
  final bool enabled;

  /// Si es true, solo lectura (no editable ni seleccionable en el calendario).
  final bool readOnly;

  /// Whether the calendar icon opens a date picker.
  final bool showPicker;

  /// Earliest date offered by the picker. Defaults to January 1st of
  /// [minDateYear].
  final DateTime? firstDate;

  /// Latest date offered by the picker. Defaults to today (no future dates).
  final DateTime? lastDate;

  @override
  State<DateField> createState() => _DateFieldState();
}

class _DateFieldState extends State<DateField> {
  TextEditingController? _ownController;

  TextEditingController get _controller =>
      widget.controller ?? (_ownController ??= TextEditingController());

  @override
  void dispose() {
    _ownController?.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final firstDate = widget.firstDate ?? DateTime(minDateYear);
    final lastDate = widget.lastDate ?? DateTime(now.year, now.month, now.day);
    final typed = _parse(_controller.text);
    final initialDate = typed != null &&
            !typed.isBefore(firstDate) &&
            !typed.isAfter(lastDate)
        ? typed
        : lastDate;

    // The app has no Material localization delegates, so the picker's own
    // strings are given in Spanish explicitly.
    final picked = await showDatePicker(
      context: context,
      initialDate: initialDate,
      firstDate: firstDate,
      lastDate: lastDate,
      helpText: 'Elegir fecha',
      cancelText: 'Cancelar',
      confirmText: 'Aceptar',
      fieldLabelText: widget.label,
      fieldHintText: 'DD/MM/AAAA',
      errorFormatText: fechaInvalidaMensaje,
      errorInvalidText: 'Fecha fuera de rango',
    );
    if (picked == null || !mounted) return;

    final text = _format(picked);
    _controller.value = TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    );
    widget.onChanged?.call(text);
  }

  static DateTime? _parse(String text) {
    if (!isValidDate(text)) return null;
    final parts = text.trim().split('/');
    return DateTime(
      int.parse(parts[2]),
      int.parse(parts[1]),
      int.parse(parts[0]),
    );
  }

  static String _format(DateTime date) {
    final dd = date.day.toString().padLeft(2, '0');
    final mm = date.month.toString().padLeft(2, '0');
    return '$dd/$mm/${date.year}';
  }

  @override
  Widget build(BuildContext context) {
    final picker = widget.showPicker && widget.prefixIcon != null;
    return CustomTextField(
      label: widget.label,
      hint: widget.hint,
      controller: _controller,
      errorText: widget.errorText,
      onChanged: widget.onChanged,
      prefixIcon: picker ? null : widget.prefixIcon,
      suffixIcon: picker ? widget.prefixIcon : null,
      onSuffixTap: picker && !widget.readOnly ? _pickDate : null,
      suffixTooltip: picker ? 'Elegir fecha' : null,
      enabled: widget.enabled,
      readOnly: widget.readOnly,
      keyboardType: TextInputType.number,
      inputFormatters: [
        const DateMaskFormatter(),
        LengthLimitingTextInputFormatter(10),
      ],
    );
  }
}
