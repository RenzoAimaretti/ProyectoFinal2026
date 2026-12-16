import 'package:mobile/domain/services/clock.dart';

/// Clock that always answers [current], so date rules are deterministic.
class FixedClock implements Clock {
  FixedClock(this.current);

  DateTime current;

  @override
  DateTime now() => current;
}
