import '../../domain/services/clock.dart';

/// [Clock] backed by the device time.
class SystemClock implements Clock {
  const SystemClock();

  @override
  DateTime now() => DateTime.now();
}
