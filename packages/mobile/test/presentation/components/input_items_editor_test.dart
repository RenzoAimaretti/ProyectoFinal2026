import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/presentation/components/inputs/custom_dropdown.dart';
import 'package:mobile/presentation/components/inputs/custom_text_field.dart';
import 'package:mobile/presentation/components/inputs/input_items_editor.dart';

void main() {
  Future<List<InputItemValue>> typeQuantity(
    WidgetTester tester,
    String quantity,
  ) async {
    var items = <InputItemValue>[];
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: SingleChildScrollView(
            child: InputItemsEditor(onItemsChanged: (value) => items = value),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Agregar insumo'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), quantity);
    await tester.pumpAndSettle();
    return items;
  }

  testWidgets('H15: the input and quantity fields carry icons', (tester) async {
    await typeQuantity(tester, '');

    expect(
      tester
          .widget<CustomDropdown<String>>(
              find.widgetWithText(CustomDropdown<String>, 'Insumo'))
          .prefixIcon,
      Icons.inventory_2_outlined,
    );
    expect(
      tester
          .widget<CustomTextField>(
              find.widgetWithText(CustomTextField, 'Cantidad'))
          .prefixIcon,
      Icons.scale_outlined,
    );
  });

  group('H43 — InputItemsEditor quantity', () {
    testWidgets('a decimal comma is parsed as a decimal', (tester) async {
      final items = await typeQuantity(tester, '12,5');

      expect(items.single.quantity, 12.5);
    });

    testWidgets('H78: a decimal point is not a number, so it becomes 0',
        (tester) async {
      final items = await typeQuantity(tester, '12.5');

      expect(items.single.quantity, 0);
    });

    testWidgets('non-numeric text still becomes 0', (tester) async {
      final items = await typeQuantity(tester, 'abc');

      expect(items.single.quantity, 0);
    });
  });
}
