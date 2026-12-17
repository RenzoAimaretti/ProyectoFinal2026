import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/utils/decimal_parser.dart';

void main() {
  group('H43 — parseDecimal', () {
    test('accepts a decimal comma', () {
      expect(parseDecimal('12,5'), 12.5);
    });


    test('ignores surrounding spaces', () {
      expect(parseDecimal(' 3 '), 3);
    });

    test('returns null for empty or non-numeric text', () {
      expect(parseDecimal(''), isNull);
      expect(parseDecimal('   '), isNull);
      expect(parseDecimal('abc'), isNull);
    });
  });

  group('H78 — only the comma is a decimal separator', () {
    test('rejects a decimal point', () {
      expect(parseDecimal('12.5'), isNull);
    });

    test('rejects thousands dots', () {
      expect(parseDecimal('1.234'), isNull);
      expect(parseDecimal('1.234,5'), isNull);
    });
  });

  group('H78 — decimalCommaError', () {
    test('says to use the comma when a text has a dot', () {
      expect(
        decimalCommaError(['3', '12.5']),
        'Usá coma para los decimales (por ejemplo 12,5).',
      );
    });

    test('is null when no text has a dot', () {
      expect(decimalCommaError(['3', '12,5', '']), isNull);
    });
  });
}
