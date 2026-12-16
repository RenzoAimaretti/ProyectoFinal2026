import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/presentation/components/inputs/custom_text_field.dart';

void main() {
  Future<void> pumpField(WidgetTester tester, CustomTextField field) {
    return tester.pumpWidget(MaterialApp(home: Scaffold(body: field)));
  }

  testWidgets('sin onSuffixTap el ícono final es decorativo', (tester) async {
    await pumpField(
      tester,
      const CustomTextField(label: 'Campo', suffixIcon: Icons.search),
    );

    expect(find.byIcon(Icons.search), findsOneWidget);
    expect(find.byType(IconButton), findsNothing);
  });

  testWidgets('con onSuffixTap el ícono final es un botón con tooltip', (tester) async {
    var taps = 0;
    await pumpField(
      tester,
      CustomTextField(
        label: 'Campo',
        suffixIcon: Icons.visibility_outlined,
        suffixTooltip: 'Mostrar',
        onSuffixTap: () => taps++,
      ),
    );

    await tester.tap(find.byTooltip('Mostrar'));

    expect(taps, 1);
  });

  group('H15 — a multi-line field keeps its icon next to the hint', () {
    Future<void> pumpThemed(WidgetTester tester, CustomTextField field) {
      return tester.pumpWidget(MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(body: field),
      ));
    }

    testWidgets('the icon sits on the first line, at the top', (tester) async {
      await pumpThemed(
        tester,
        const CustomTextField(
          label: 'Observaciones',
          hint: 'Detalles del trabajo...',
          maxLines: 3,
          prefixIcon: Icons.notes,
        ),
      );

      final iconCenter = tester.getCenter(find.byIcon(Icons.notes)).dy;
      final hintCenter =
          tester.getCenter(find.text('Detalles del trabajo...')).dy;
      expect((iconCenter - hintCenter).abs(), lessThanOrEqualTo(2));
    });

    testWidgets('a single-line field keeps its icon centered', (tester) async {
      await pumpThemed(
        tester,
        const CustomTextField(
          label: 'Litros',
          hint: '0',
          prefixIcon: Icons.local_gas_station,
        ),
      );

      final iconCenter =
          tester.getCenter(find.byIcon(Icons.local_gas_station)).dy;
      final fieldCenter = tester.getCenter(find.byType(TextField)).dy;
      expect((iconCenter - fieldCenter).abs(), lessThanOrEqualTo(1));
    });
  });
}
