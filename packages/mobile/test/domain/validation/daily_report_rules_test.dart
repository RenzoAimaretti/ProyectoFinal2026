import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/validation/daily_report_rules.dart';
import 'package:mobile/domain/validation/item_quantity_rule.dart';

void main() {
  final now = DateTime(2026, 6, 15, 10);

  group('H45 — DailyReportRules.checkDate', () {
    test('today is accepted', () {
      expect(
        () => DailyReportRules.checkDate(DateTime(2026, 6, 15), now: now),
        returnsNormally,
      );
    });

    test('tomorrow is rejected with the form message', () {
      expect(
        () => DailyReportRules.checkDate(DateTime(2026, 6, 16), now: now),
        throwsA(
          isA<InvalidWorkDataException>().having(
            (e) => e.message,
            'message',
            'No se permiten fechas futuras',
          ),
        ),
      );
    });
  });

  group('H45 — DailyReportRules.checkWork', () {
    test('positive hectares and hours are accepted', () {
      expect(
        () => DailyReportRules.checkWork(hectares: 12.5, hours: 8),
        returnsNormally,
      );
    });

    for (final (hectares, hours) in [
      (0.0, 8.0),
      (12.5, 0.0),
      (null, 8.0),
      (12.5, null),
      (-1.0, 8.0),
    ]) {
      test('hectares $hectares and hours $hours are rejected', () {
        expect(
          () => DailyReportRules.checkWork(hectares: hectares, hours: hours),
          throwsA(
            isA<InvalidWorkDataException>().having(
              (e) => e.message,
              'message',
              'Las hectáreas y las horas deben ser mayores a 0',
            ),
          ),
        );
      });
    }
  });

  group('H23 — DailyReportRules.checkItems', () {
    test('no items → DailyReportWithoutItemsException', () {
      expect(
        () => DailyReportRules.checkItems(const []),
        throwsA(
          isA<DailyReportWithoutItemsException>().having(
            (e) => e.message,
            'message',
            'El parte debe tener al menos un insumo consumido',
          ),
        ),
      );
    });

    test('an item with quantity 0 → InvalidItemQuantityException', () {
      expect(
        () => DailyReportRules.checkItems(const [3, 0]),
        throwsA(isA<InvalidItemQuantityException>()),
      );
    });

    test('positive quantities are accepted', () {
      expect(
        () => DailyReportRules.checkItems(const [3, 0.5]),
        returnsNormally,
      );
    });
  });

  group('H45 — checkItemQuantities', () {
    test('an empty list is accepted (receptions may have no items)', () {
      expect(() => checkItemQuantities(const []), returnsNormally);
    });

    test('a negative quantity is rejected with the operator message', () {
      expect(
        () => checkItemQuantities(const [-2]),
        throwsA(
          isA<InvalidItemQuantityException>().having(
            (e) => e.message,
            'message',
            'Las cantidades de los insumos deben ser mayores a 0',
          ),
        ),
      );
    });
  });
}
