/// Source of the current time for domain rules (`ClockPort` in
/// `docs/hexagonal-conventions.md`).
///
/// Use cases ask this port instead of calling `DateTime.now()`, so their date
/// rules can be tested with a fixed time. `main.dart` wires the system clock.
abstract interface class Clock {
  DateTime now();
}
