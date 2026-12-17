/// Parses a number typed by the operator: the decimal separator is the comma.
///
/// "12,5" is read as 12.5. A dot is not accepted, neither as a decimal point
/// nor to group thousands: operators type no thousands separator and use the
/// comma for decimals (H78, L73). Returns null for empty or non-numeric text,
/// or for text with a dot.
double? parseDecimal(String value) {
  final text = value.trim();
  if (text.contains('.')) return null;
  return double.tryParse(text.replaceAll(',', '.'));
}

/// Shown when a number was typed with a dot (H78).
const decimalCommaMessage = 'Usá coma para los decimales (por ejemplo 12,5).';

/// [decimalCommaMessage] when any of [texts] has a dot, otherwise null. The
/// forms check it before their other rules, so a dotted number is not
/// reported as missing or zero.
String? decimalCommaError(Iterable<String> texts) =>
    texts.any((text) => text.contains('.')) ? decimalCommaMessage : null;
