import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/common/date_text.dart';

void main() {
  group('H45 — formatDateText', () {
    test('pads day and month as DD/MM/AAAA', () {
      expect(formatDateText(DateTime(2026, 3, 1)), '01/03/2026');
      expect(formatDateText(DateTime(2026, 12, 16, 18, 30)), '16/12/2026');
    });
  });

  group('H45 — parseDateText', () {
    test('reads DD/MM/AAAA as a date at midnight', () {
      expect(parseDateText('01/03/2026'), DateTime(2026, 3, 1));
      expect(parseDateText(' 16/12/2026 '), DateTime(2026, 12, 16));
    });

    test('rejects text that is not DD/MM/AAAA', () {
      expect(parseDateText(''), isNull);
      expect(parseDateText('1/3/2026'), isNull);
      expect(parseDateText('2026-03-01'), isNull);
    });

    test('rejects a day that does not exist', () {
      expect(parseDateText('31/02/2026'), isNull);
      expect(parseDateText('00/01/2026'), isNull);
      expect(parseDateText('01/13/2026'), isNull);
    });

    test('round-trips with formatDateText', () {
      final date = DateTime(2024, 2, 29);
      expect(parseDateText(formatDateText(date)), date);
    });
  });
}
