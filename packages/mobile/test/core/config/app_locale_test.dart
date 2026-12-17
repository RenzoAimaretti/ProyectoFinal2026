import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/config/app_locale.dart';
import 'package:mobile/presentation/components/inputs/date_field.dart';

void main() {
  testWidgets('the date picker shows Spanish month and weekday names (H65)', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.75;
    addTearDown(tester.view.reset);
    final controller = TextEditingController(text: '09/12/2026');
    addTearDown(controller.dispose);

    await tester.pumpWidget(
      MaterialApp(
        locale: appLocale,
        supportedLocales: appSupportedLocales,
        localizationsDelegates: appLocalizationsDelegates,
        home: Scaffold(
          body: DateField(
            controller: controller,
            lastDate: DateTime(2026, 12, 31),
          ),
        ),
      ),
    );
    await tester.tap(find.byTooltip('Elegir fecha'));
    await tester.pumpAndSettle();

    expect(find.textContaining('diciembre'), findsWidgets);
    expect(find.textContaining('December'), findsNothing);
    expect(find.text('Elegir fecha'), findsOneWidget);
  });
}
