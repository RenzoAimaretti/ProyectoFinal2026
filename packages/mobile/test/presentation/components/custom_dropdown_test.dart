import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/presentation/components/inputs/custom_dropdown.dart';

void main() {
  Future<void> pumpDropdown(WidgetTester tester, double width) {
    return tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: Center(
            child: SizedBox(
              width: width,
              child: CustomDropdown<String>(
                label: 'Unidad',
                items: const [
                  DropdownMenuItem(value: 'L', child: Text('L')),
                  DropdownMenuItem(value: 'KG', child: Text('KG')),
                ],
                onChanged: (_) {},
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// The hint is fully drawn: not cut by the field and not ellipsized.
  void expectHintFits(WidgetTester tester, Finder hint) {
    final paragraph = tester.renderObject<RenderParagraph>(hint);
    expect(paragraph.didExceedMaxLines, isFalse);
    expect(
      paragraph.size.width,
      greaterThanOrEqualTo(
        paragraph.getMaxIntrinsicWidth(double.infinity) - 0.5,
      ),
    );
    final arrow = find.byIcon(Icons.keyboard_arrow_down_rounded);
    expect(
      tester.getRect(hint).right,
      lessThanOrEqualTo(tester.getRect(arrow).left + 0.5),
    );
  }

  testWidgets('H27: a narrow dropdown shows a hint that is not truncated', (
    tester,
  ) async {
    await pumpDropdown(tester, 110);

    expect(find.textContaining('Selecci'), findsNothing);
    expectHintFits(tester, find.text('Elegir'));
  });

  testWidgets('a wide dropdown keeps the full hint', (tester) async {
    await pumpDropdown(tester, 360);

    expectHintFits(tester, find.text('Seleccionar...'));
  });
}
