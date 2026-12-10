import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/presentation/components/badges/sync_pending_badge.dart';

void main() {
  Future<void> pumpBadge(WidgetTester tester, Stream<int> count) {
    return tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          appBar: AppBar(actions: [SyncPendingBadge(pendingCount: count)]),
        ),
      ),
    );
  }

  testWidgets('with no pending rows renders nothing', (tester) async {
    await pumpBadge(tester, Stream.value(0));
    await tester.pump();

    expect(find.textContaining('pendiente'), findsNothing);
    expect(find.byIcon(Icons.sync_rounded), findsNothing);
  });

  testWidgets('before the stream emits renders nothing', (tester) async {
    final controller = StreamController<int>();
    addTearDown(controller.close);

    await pumpBadge(tester, controller.stream);

    expect(find.textContaining('pendiente'), findsNothing);
  });

  testWidgets('with one pending row shows the singular label', (tester) async {
    await pumpBadge(tester, Stream.value(1));
    await tester.pump();

    expect(find.text('1 pendiente'), findsOneWidget);
    expect(find.byIcon(Icons.sync_rounded), findsOneWidget);
  });

  testWidgets('with several pending rows shows the plural label', (
    tester,
  ) async {
    await pumpBadge(tester, Stream.value(3));
    await tester.pump();

    expect(find.text('3 pendientes'), findsOneWidget);
  });

  testWidgets('follows the stream and hides again when it drops to zero', (
    tester,
  ) async {
    final controller = StreamController<int>();
    addTearDown(controller.close);
    await pumpBadge(tester, controller.stream);

    controller.add(2);
    await tester.pump();
    expect(find.text('2 pendientes'), findsOneWidget);

    controller.add(0);
    // One pump delivers the event, the next one rebuilds with it.
    await tester.pump();
    await tester.pump();
    expect(find.textContaining('pendiente'), findsNothing);
  });
}
