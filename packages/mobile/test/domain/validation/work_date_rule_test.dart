import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/validation/work_date_rule.dart';

void main() {
  group('H45 — isAfterToday: "future" means after the end of today', () {
    final now = DateTime(2026, 6, 15, 10, 30);

    test('a later hour of today is not future', () {
      expect(
        isAfterToday(DateTime(2026, 6, 15, 23, 59, 59), now: now),
        isFalse,
      );
    });

    test('today at midnight is not future', () {
      expect(isAfterToday(DateTime(2026, 6, 15), now: now), isFalse);
    });

    test('a past day is not future', () {
      expect(isAfterToday(DateTime(2026, 6, 14), now: now), isFalse);
    });

    test('tomorrow at midnight is future', () {
      expect(isAfterToday(DateTime(2026, 6, 16), now: now), isTrue);
    });

    test('the end of the month rolls over to the next month', () {
      final lastDay = DateTime(2026, 6, 30, 22);
      expect(isAfterToday(DateTime(2026, 7, 1), now: lastDay), isTrue);
      expect(
        isAfterToday(DateTime(2026, 6, 30, 23, 59), now: lastDay),
        isFalse,
      );
    });
  });
}
