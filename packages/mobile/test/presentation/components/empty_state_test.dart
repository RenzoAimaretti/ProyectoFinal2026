import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/presentation/components/empty_state.dart';

void main() {
  testWidgets(
    'H69: a short box scrolls the empty state instead of overflowing',
    (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: const Scaffold(
            body: SizedBox(
              height: 120,
              child: EmptyState(
                icon: Icons.assignment_outlined,
                title: 'No tenés tareas asignadas',
                subtitle: 'Tocá el botón + para cargar un parte.',
              ),
            ),
          ),
        ),
      );

      expect(tester.takeException(), isNull);
      expect(find.text('No tenés tareas asignadas'), findsOneWidget);
    },
  );

  testWidgets('a tall box keeps the empty state centered', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: const Scaffold(
          body: SizedBox(
            height: 600,
            width: 400,
            child: EmptyState(icon: Icons.inbox, title: 'Vacío'),
          ),
        ),
      ),
    );

    final center = tester.getCenter(find.text('Vacío'));
    expect(center.dx, closeTo(200, 1));
    // The icon (96) and gap (16) sit above the title: the block is centered.
    expect(center.dy, greaterThan(250));
    expect(center.dy, lessThan(400));
  });
}
