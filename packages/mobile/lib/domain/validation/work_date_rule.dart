/// Whether [date] falls after the end of the day of [now] (H45).
///
/// Every form and use case reads "future" this way: any time of today is
/// allowed, from tomorrow at midnight on it is future. Records describe work
/// already done, so a future date is rejected (C1).
bool isAfterToday(DateTime date, {required DateTime now}) {
  final startOfTomorrow = DateTime(now.year, now.month, now.day + 1);
  return !date.isBefore(startOfTomorrow);
}
