/// Date text as the operator reads and types it: `DD/MM/AAAA` (H45).
///
/// The one place the forms and lists turn a date into text and back.
library;

/// Formats [date] as `DD/MM/AAAA`; the time of day is ignored.
String formatDateText(DateTime date) {
  final dd = date.day.toString().padLeft(2, '0');
  final mm = date.month.toString().padLeft(2, '0');
  return '$dd/$mm/${date.year}';
}

/// Reads `DD/MM/AAAA` as a date at midnight, or null when the text has
/// another shape or names a day that does not exist (for example 31/02).
DateTime? parseDateText(String text) {
  final match = RegExp(r'^(\d{2})/(\d{2})/(\d{4})$').firstMatch(text.trim());
  if (match == null) return null;
  final day = int.parse(match.group(1)!);
  final month = int.parse(match.group(2)!);
  final year = int.parse(match.group(3)!);
  final date = DateTime(year, month, day);
  if (date.year != year || date.month != month || date.day != day) {
    return null;
  }
  return date;
}
