/// Parses a number typed by the operator, accepting a decimal comma.
///
/// The phone keyboard in Spanish offers "," as the decimal separator, so
/// "12,5" is read as 12.5, like "12.5". Returns null for empty or non-numeric
/// text.
double? parseDecimal(String value) =>
    double.tryParse(value.trim().replaceAll(',', '.'));
