import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/presentation/components/badges/sync_rejected_badge.dart';

void main() {
  Future<void> pumpBadge(
    WidgetTester tester,
    int count, {
    VoidCallback? onTap,
  }) {
    return tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          appBar: AppBar(
            actions: [
              SyncRejectedBadge(count: count, onTap: onTap ?? () {}),
            ],
          ),
        ),
      ),
    );
  }

  testWidgets('with rejected records shows "N con error" and opens on tap', (
    tester,
  ) async {
    var taps = 0;
    await pumpBadge(tester, 2, onTap: () => taps++);
    await tester.pump();

    expect(find.text('2 con error'), findsOneWidget);

    await tester.tap(find.text('2 con error'));
    expect(taps, 1);
  });
}
