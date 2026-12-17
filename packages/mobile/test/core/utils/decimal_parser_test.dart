import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/utils/decimal_parser.dart';

void main() {
  group('H43 — parseDecimal', () {
    test('accepts a decimal comma', () {
      expect(parseDecimal('12,5'), 12.5);
    });

    test('accepts a decimal point', () {
      expect(parseDecimal('12.5'), 12.5);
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
}
