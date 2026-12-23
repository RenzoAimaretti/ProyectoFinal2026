import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/presentation/components/status/sync_status_bar.dart';

void main() {
  late int rejectedTaps;

  setUp(() => rejectedTaps = 0);

  Future<void> pumpBar(
    WidgetTester tester, {
    Stream<bool>? online,
    int pending = 0,
    int rejected = 0,
  }) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: SyncStatusBar(
            online: online,
            pendingCount: Stream.value(pending),
            rejectedCount: Stream.value(rejected),
            onRejectedTap: () => rejectedTaps++,
          ),
        ),
      ),
    );
    await tester.pump();
  }

  testWidgets('H17: online with pending records', (tester) async {
    await pumpBar(tester, online: Stream.value(true), pending: 3);

    expect(find.text('En línea'), findsOneWidget);
    expect(find.text('3 pendientes'), findsOneWidget);
    expect(find.text('Todo sincronizado'), findsNothing);
  });

  testWidgets('H17: offline with nothing pending', (tester) async {
    await pumpBar(tester, online: Stream.value(false));

    expect(find.text('Sin conexión'), findsOneWidget);
    expect(find.text('Todo sincronizado'), findsOneWidget);
    expect(find.textContaining('con error'), findsNothing);
  });

  testWidgets('H17: follows connectivity changes', (tester) async {
    final online = Stream<bool>.fromIterable([true, false]);
    await pumpBar(tester, online: online, pending: 1);
    await tester.pump();

    expect(find.text('Sin conexión'), findsOneWidget);
    expect(find.text('1 pendiente'), findsOneWidget);
  });

  testWidgets('without a connectivity stream it shows only the sync state', (
    tester,
  ) async {
    await pumpBar(tester, pending: 2);

    expect(find.text('En línea'), findsNothing);
    expect(find.text('Sin conexión'), findsNothing);
    expect(find.text('2 pendientes'), findsOneWidget);
  });

  testWidgets('the red rejected badge opens the error list', (tester) async {
    await pumpBar(tester, rejected: 2);

    await tester.tap(find.text('2 con error'));

    expect(rejectedTaps, 1);
  });

  testWidgets('H86: "Todo sincronizado" is not shown next to a rejected record', (
    tester,
  ) async {
    await pumpBar(tester, rejected: 1);

    expect(find.text('1 con error'), findsOneWidget);
    expect(find.text('Todo sincronizado'), findsNothing);
  });

  testWidgets('H86: pending and rejected records are both shown', (
    tester,
  ) async {
    await pumpBar(tester, pending: 2, rejected: 1);

    expect(find.text('2 pendientes'), findsOneWidget);
    expect(find.text('1 con error'), findsOneWidget);
  });
}
