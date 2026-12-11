import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/auth/login_view.dart';
import 'package:mobile/app/home/dashboard_view.dart';
import 'package:mobile/core/config/app_locale.dart';
import 'package:mobile/data/services/app_database.dart';
import 'package:mobile/main.dart';

void main() {
  testWidgets('MyApp with no stored session boots to the login screen',
      (WidgetTester tester) async {
    final db = AppDatabase.forTesting(NativeDatabase.memory());
    await tester.pumpWidget(MyApp(database: db));
    await tester.pumpAndSettle();

    expect(find.byType(LoginView), findsOneWidget);
    expect(find.byType(DashboardView), findsNothing);
    await db.close();
  });

  testWidgets('MyApp runs in Argentine Spanish (H65)', (tester) async {
    final db = AppDatabase.forTesting(NativeDatabase.memory());
    await tester.pumpWidget(MyApp(database: db));
    await tester.pumpAndSettle();

    final context = tester.element(find.byType(LoginView));
    expect(Localizations.localeOf(context), appLocale);
    expect(MaterialLocalizations.of(context).cancelButtonLabel, 'Cancelar');
    await db.close();
  });
}
