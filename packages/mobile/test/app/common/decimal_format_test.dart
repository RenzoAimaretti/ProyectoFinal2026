import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/common/decimal_format.dart';

void main() {
  group('H16 — formatDecimal (es-AR)', () {
    test('uses a decimal comma', () {
      expect(formatDecimal(12.5), '12,5');
    });

    test('drops a zero fraction', () {
      expect(formatDecimal(120), '120');
      expect(formatDecimal(0), '0');
    });

    test('groups thousands with a dot', () {
      expect(formatDecimal(1234.5), '1.234,5');
      expect(formatDecimal(1234567), '1.234.567');
    });

    test('rounds to the maximum decimals and trims trailing zeros', () {
      expect(formatDecimal(3.14159), '3,14');
      expect(formatDecimal(2.10), '2,1');
      expect(formatDecimal(0.005, maxDecimals: 2), '0,01');
    });

    test('keeps a fixed number of decimals when asked', () {
      expect(formatDecimal(21, minDecimals: 1, maxDecimals: 1), '21,0');
      expect(formatDecimal(12.54, minDecimals: 1, maxDecimals: 1), '12,5');
    });

    test('formats negative numbers', () {
      expect(formatDecimal(-3.25), '-3,25');
      expect(formatDecimal(-1500), '-1.500');
    });

    test('a value that rounds to zero is not shown as negative', () {
      expect(formatDecimal(-0.001), '0');
    });
  });
}
