import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/home/logout_button.dart';
import 'package:mobile/domain/errors.dart';

void main() {
  late List<bool> calls;
  late int pending;
  late int rejected;

  Future<void> onLogout({required bool discardPending}) async {
    calls.add(discardPending);
    if (!discardPending && pending + rejected > 0) {
      throw PendingSyncOnLogoutException(pending, rejectedCount: rejected);
    }
  }

  Future<void> pumpButton(WidgetTester tester) {
    return tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          appBar: AppBar(actions: [LogoutButton(onLogout: onLogout)]),
        ),
      ),
    );
  }

  setUp(() {
    calls = [];
    pending = 0;
    rejected = 0;
  });

  testWidgets('sin pendientes cierra sesión directo, sin diálogo', (tester) async {
    await pumpButton(tester);

    await tester.tap(find.byTooltip('Cerrar sesión'));
    await tester.pumpAndSettle();

    expect(calls, [false]);
    expect(find.byType(AlertDialog), findsNothing);
  });

  testWidgets('con pendientes avisa cuántos hay y "Descartar y salir" confirma el descarte',
      (tester) async {
    pending = 3;
    await pumpButton(tester);

    await tester.tap(find.byTooltip('Cerrar sesión'));
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsOneWidget);
    expect(find.textContaining('3 registros sin sincronizar'), findsOneWidget);

    await tester.tap(find.text('Descartar y salir'));
    await tester.pumpAndSettle();

    expect(calls, [false, true]);
    expect(find.byType(AlertDialog), findsNothing);
  });

  testWidgets('con un solo pendiente usa el singular', (tester) async {
    pending = 1;
    await pumpButton(tester);

    await tester.tap(find.byTooltip('Cerrar sesión'));
    await tester.pumpAndSettle();

    expect(
      find.text('Hay 1 registro sin sincronizar. Si cierra la sesión ahora, '
          'se descartará y no se enviará.'),
      findsOneWidget,
    );
  });

  testWidgets('"Cancelar" cierra el aviso sin cerrar sesión', (tester) async {
    pending = 1;
    await pumpButton(tester);

    await tester.tap(find.byTooltip('Cerrar sesión'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cancelar'));
    await tester.pumpAndSettle();

    expect(calls, [false]);
    expect(find.byType(AlertDialog), findsNothing);
  });

  testWidgets('with pending and rejected records reports both counts separately',
      (tester) async {
    pending = 2;
    rejected = 1;
    await pumpButton(tester);

    await tester.tap(find.byTooltip('Cerrar sesión'));
    await tester.pumpAndSettle();

    expect(
      find.text('Hay 2 registros pendientes y 1 con error sin sincronizar. '
          'Si cierra la sesión ahora, se descartarán y no se enviarán.'),
      findsOneWidget,
    );
  });

  testWidgets('with rejected records only names them as errors and still discards on confirm',
      (tester) async {
    rejected = 1;
    await pumpButton(tester);

    await tester.tap(find.byTooltip('Cerrar sesión'));
    await tester.pumpAndSettle();

    expect(
      find.text('Hay 1 registro con error sin sincronizar. Si cierra la '
          'sesión ahora, se descartará y no se enviará.'),
      findsOneWidget,
    );

    await tester.tap(find.text('Descartar y salir'));
    await tester.pumpAndSettle();

    expect(calls, [false, true]);
  });

  group('H51 — a failing logout', () {
    Future<void> pumpFailing(
      WidgetTester tester,
      Future<void> Function({required bool discardPending}) failing,
    ) {
      return tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            appBar: AppBar(actions: [LogoutButton(onLogout: failing)]),
          ),
        ),
      );
    }

    testWidgets('clearAll failing shows a message instead of staying silent',
        (tester) async {
      await pumpFailing(tester, ({required bool discardPending}) async {
        throw const FileSystemException(
          'Cannot delete file',
          '/data/user/0/com.agrolify.mobile/app_flutter/agrolify.sqlite',
        );
      });

      await tester.tap(find.byTooltip('Cerrar sesión'));
      await tester.pumpAndSettle();

      expect(find.text(logoutFailedMessage), findsOneWidget);
      expect(find.textContaining('/data'), findsNothing);
    });

    testWidgets('a failure after confirming the discard also shows a message',
        (tester) async {
      await pumpFailing(tester, ({required bool discardPending}) async {
        if (!discardPending) throw PendingSyncOnLogoutException(2);
        throw StateError('clearAll failed');
      });

      await tester.tap(find.byTooltip('Cerrar sesión'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Descartar y salir'));
      await tester.pumpAndSettle();

      expect(find.text(logoutFailedMessage), findsOneWidget);
    });
  });
}
