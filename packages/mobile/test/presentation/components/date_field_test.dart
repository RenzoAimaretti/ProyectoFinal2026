import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/presentation/components/inputs/date_field.dart';

/// Pumps a [DateField] bound to [controller] and returns the values received
/// by its `onChanged` callback.
Future<List<String>> _pumpField(
  WidgetTester tester,
  TextEditingController controller,
) async {
  final changes = <String>[];
  await tester.pumpWidget(
    MaterialApp(
      home: Scaffold(
        body: DateField(controller: controller, onChanged: changes.add),
      ),
    ),
  );
  return changes;
}

/// Types one character at the end of the field, as the keyboard does.
Future<void> _type(
  WidgetTester tester,
  TextEditingController controller,
  String char,
) async {
  final text = controller.text + char;
  tester.testTextInput.updateEditingValue(
    TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    ),
  );
  await tester.pump();
}

/// Presses backspace with the cursor at the end of the field.
Future<void> _backspace(
  WidgetTester tester,
  TextEditingController controller,
) async {
  final current = controller.text;
  if (current.isEmpty) return;
  final text = current.substring(0, current.length - 1);
  tester.testTextInput.updateEditingValue(
    TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    ),
  );
  await tester.pump();
}

void main() {
  group('DateField typing', () {
    testWidgets('typing digits inserts the separators as dd/mm/yyyy', (
      tester,
    ) async {
      final controller = TextEditingController();
      await _pumpField(tester, controller);
      await tester.showKeyboard(find.byType(TextField));

      for (final digit in '09122026'.split('')) {
        await _type(tester, controller, digit);
      }

      expect(controller.text, '09/12/2026');
    });

    testWidgets('repeated backspaces from a full date empty the field', (
      tester,
    ) async {
      final controller = TextEditingController();
      await _pumpField(tester, controller);
      await tester.showKeyboard(find.byType(TextField));
      for (final digit in '09122026'.split('')) {
        await _type(tester, controller, digit);
      }
      expect(controller.text, '09/12/2026');

      final seen = <String>[];
      for (var i = 0; i < 10 && controller.text.isNotEmpty; i++) {
        await _backspace(tester, controller);
        seen.add(controller.text);
      }

      expect(controller.text, isEmpty, reason: 'texts seen: $seen');
      expect(seen, contains('09/1'));
    });

    testWidgets('after deleting into the month, typing rebuilds the date', (
      tester,
    ) async {
      final controller = TextEditingController();
      await _pumpField(tester, controller);
      await tester.showKeyboard(find.byType(TextField));
      for (final digit in '09122026'.split('')) {
        await _type(tester, controller, digit);
      }
      for (var i = 0; i < 10 && controller.text.length > 4; i++) {
        await _backspace(tester, controller);
      }
      expect(controller.text, '09/1');

      for (final digit in '12025'.split('')) {
        await _type(tester, controller, digit);
      }

      expect(controller.text, '09/11/2025');
    });
  });

  group('DateMaskFormatter', () {
    const formatter = DateMaskFormatter();

    TextEditingValue edit(String oldText, String newText, {int? cursor}) =>
        formatter.formatEditUpdate(
          TextEditingValue(
            text: oldText,
            selection: TextSelection.collapsed(offset: oldText.length),
          ),
          TextEditingValue(
            text: newText,
            selection: TextSelection.collapsed(
              offset: cursor ?? newText.length,
            ),
          ),
        );

    test('deleting the trailing separator does not re-insert it', () {
      expect(edit('09/12/', '09/12').text, isNot('09/12/'));
    });

    test(
      'deleting a separator in the middle also deletes the digit before',
      () {
        // Cursor right after "09/", backspace removes the "/".
        final result = edit('09/12/2026', '0912/2026', cursor: 2);

        expect(result.text, '01/22/026');
        expect(result.selection.baseOffset, 1);
      },
    );

    test('pasted text keeps only the first eight digits', () {
      expect(edit('', 'ab0912202699').text, '09/12/2026');
    });
  });

  group('isValidDate year rule', () {
    final thisYear = DateTime.now().year;

    test('rejects implausible years', () {
      expect(isValidDate('09/12/1012'), isFalse);
      expect(isValidDate('31/12/1999'), isFalse);
      expect(isValidDate('01/01/${thisYear + 2}'), isFalse);
      expect(dateValidationMessage('09/12/1012'), fechaInvalidaMensaje);
    });

    test('accepts years from 2000 to next year', () {
      expect(isValidDate('01/01/2000'), isTrue);
      expect(isValidDate('15/06/$thisYear'), isTrue);
      expect(isValidDate('31/12/${thisYear + 1}'), isTrue);
    });

    test('still rejects impossible days and months', () {
      expect(isValidDate('31/02/2024'), isFalse);
      expect(isValidDate('29/02/2023'), isFalse);
      expect(isValidDate('29/02/2024'), isTrue);
      expect(isValidDate('10/13/2024'), isFalse);
    });
  });

  group('DateField calendar picker', () {
    testWidgets('tapping the calendar icon opens a Spanish date picker '
        'limited to 2000..today', (tester) async {
      final controller = TextEditingController();
      await _pumpField(tester, controller);

      await tester.tap(find.byIcon(Icons.calendar_today_outlined));
      await tester.pumpAndSettle();

      final dialog = tester.widget<DatePickerDialog>(
        find.byType(DatePickerDialog),
      );
      final now = DateTime.now();
      expect(dialog.firstDate, DateTime(2000));
      expect(dialog.lastDate, DateTime(now.year, now.month, now.day));
      expect(find.text('Cancelar'), findsOneWidget);
      expect(find.text('Aceptar'), findsOneWidget);
    });

    testWidgets('the chosen date fills the field and fires onChanged', (
      tester,
    ) async {
      final controller = TextEditingController(text: '05/03/2025');
      final changes = await _pumpField(tester, controller);

      await tester.tap(find.byIcon(Icons.calendar_today_outlined));
      await tester.pumpAndSettle();
      await tester.tap(find.text('20'));
      await tester.pump();
      await tester.tap(find.text('Aceptar'));
      await tester.pumpAndSettle();

      expect(controller.text, '20/03/2025');
      expect(changes, ['20/03/2025']);
    });

    testWidgets('cancelling the picker leaves the field unchanged', (
      tester,
    ) async {
      final controller = TextEditingController(text: '05/03/2025');
      final changes = await _pumpField(tester, controller);

      await tester.tap(find.byIcon(Icons.calendar_today_outlined));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancelar'));
      await tester.pumpAndSettle();

      expect(controller.text, '05/03/2025');
      expect(changes, isEmpty);
    });

    testWidgets('works without an external controller', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(home: Scaffold(body: DateField())),
      );

      await tester.tap(find.byIcon(Icons.calendar_today_outlined));
      await tester.pumpAndSettle();
      await tester.tap(find.text('1'));
      await tester.pump();
      await tester.tap(find.text('Aceptar'));
      await tester.pumpAndSettle();

      final now = DateTime.now();
      final mm = now.month.toString().padLeft(2, '0');
      expect(find.text('01/$mm/${now.year}'), findsOneWidget);
    });
  });
}
