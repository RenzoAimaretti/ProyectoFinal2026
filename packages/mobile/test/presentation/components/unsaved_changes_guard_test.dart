import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/presentation/components/dialogs/unsaved_changes_guard.dart';

/// Opens a page wrapped in [UnsavedChangesGuard] on top of a home page, so a
/// pop has somewhere to go back to.
Future<void> _openGuardedPage(
  WidgetTester tester, {
  required bool hasUnsavedChanges,
  bool isSaving = false,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      home: Builder(
        builder: (context) => Scaffold(
          body: TextButton(
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (pageContext) => UnsavedChangesGuard(
                  hasUnsavedChanges: hasUnsavedChanges,
                  isSaving: isSaving,
                  child: Scaffold(
                    appBar: AppBar(title: const Text('Form')),
                    body: TextButton(
                      onPressed: () => Navigator.of(pageContext).pop(),
                      child: const Text('Save'),
                    ),
                  ),
                ),
              ),
            ),
            child: const Text('Open'),
          ),
        ),
      ),
    ),
  );
  await tester.tap(find.text('Open'));
  await tester.pumpAndSettle();
}

void main() {
  group('UnsavedChangesGuard', () {
    testWidgets('without changes, back leaves at once', (tester) async {
      await _openGuardedPage(tester, hasUnsavedChanges: false);

      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('Form'), findsNothing);
      expect(find.text('Open'), findsOneWidget);
    });

    testWidgets('with changes, back asks before leaving', (tester) async {
      await _openGuardedPage(tester, hasUnsavedChanges: true);

      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.text('¿Descartar los datos cargados?'), findsOneWidget);
      expect(find.text('Form'), findsOneWidget);
    });

    testWidgets('"Seguir editando" keeps the page open', (tester) async {
      await _openGuardedPage(tester, hasUnsavedChanges: true);

      await tester.pageBack();
      await tester.pumpAndSettle();
      await tester.tap(find.text('Seguir editando'));
      await tester.pumpAndSettle();

      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('Form'), findsOneWidget);
    });

    testWidgets('"Descartar" leaves the page', (tester) async {
      await _openGuardedPage(tester, hasUnsavedChanges: true);

      await tester.pageBack();
      await tester.pumpAndSettle();
      await tester.tap(find.text('Descartar'));
      await tester.pumpAndSettle();

      expect(find.text('Form'), findsNothing);
      expect(find.text('Open'), findsOneWidget);
    });

    testWidgets('the system back button also asks', (tester) async {
      await _openGuardedPage(tester, hasUnsavedChanges: true);

      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();

      expect(find.text('¿Descartar los datos cargados?'), findsOneWidget);
      expect(find.text('Form'), findsOneWidget);
    });

    testWidgets('a pop the page makes itself (after saving) does not ask', (
      tester,
    ) async {
      await _openGuardedPage(tester, hasUnsavedChanges: true);

      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();

      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('Open'), findsOneWidget);
    });
    testWidgets('H51: while saving, back is blocked and nothing is asked', (
      tester,
    ) async {
      await _openGuardedPage(
        tester,
        hasUnsavedChanges: true,
        isSaving: true,
      );

      await tester.pageBack();
      await tester.pumpAndSettle();
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();

      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('Form'), findsOneWidget);
    });

    testWidgets('H51: while saving, the page can still close itself', (
      tester,
    ) async {
      await _openGuardedPage(
        tester,
        hasUnsavedChanges: true,
        isSaving: true,
      );

      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();

      expect(find.text('Open'), findsOneWidget);
    });
  });
}
