import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_colors.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/presentation/components/cards/list_item_tile.dart';

void main() {
  Future<void> pumpTile(WidgetTester tester, {VoidCallback? onTap}) {
    return tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: ListView(
            children: [
              ListItemTile(
                leading: const Icon(Icons.schedule),
                title: const Text('Pendiente'),
                subtitle: const Text('Siembra · Lote 1'),
                trailing: const Text('badge'),
                onTap: onTap,
              ),
            ],
          ),
        ),
      ),
    );
  }

  testWidgets('muestra leading, título, subtítulo y trailing', (tester) async {
    await pumpTile(tester);

    expect(find.byIcon(Icons.schedule), findsOneWidget);
    expect(find.text('Pendiente'), findsOneWidget);
    expect(find.text('Siembra · Lote 1'), findsOneWidget);
    expect(find.text('badge'), findsOneWidget);
  });

  testWidgets(
      'pinta su fondo en un Material propio y recortado, no en el del Scaffold '
      '(si no, al hacer scroll se dibuja sobre el encabezado)', (tester) async {
    await pumpTile(tester);

    final listTile = tester.widget<ListTile>(find.byType(ListTile));
    expect(listTile.tileColor, isNull);

    final nearestMaterial = tester.widget<Material>(
      find
          .ancestor(of: find.byType(ListTile), matching: find.byType(Material))
          .first,
    );
    expect(nearestMaterial.color, AppColors.card);
    expect(nearestMaterial.clipBehavior, Clip.antiAlias);
    expect(nearestMaterial.shape, isA<RoundedRectangleBorder>());

    // El Material más cercano está dentro del ListView (el scroll lo recorta).
    expect(
      find.ancestor(
        of: find.byWidget(nearestMaterial),
        matching: find.byType(ListView),
      ),
      findsOneWidget,
    );
  });

  testWidgets('el tap llega al callback', (tester) async {
    var taps = 0;
    await pumpTile(tester, onTap: () => taps++);

    await tester.tap(find.text('Pendiente'));

    expect(taps, 1);
  });

  group('H85 — trailing badge', () {
    Future<void> pumpSized(
      WidgetTester tester, {
      required double width,
      required double textScale,
    }) async {
      tester.view.physicalSize = Size(width, 640);
      tester.view.devicePixelRatio = 1;
      tester.platformDispatcher.textScaleFactorTestValue = textScale;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await pumpTile(tester);
    }

    testWidgets('goes below the text on a small screen with large text', (
      tester,
    ) async {
      await pumpSized(tester, width: 360, textScale: 1.3);

      expect(
        tester.getTopLeft(find.text('badge')).dy,
        greaterThanOrEqualTo(
          tester.getBottomLeft(find.text('Siembra · Lote 1')).dy,
        ),
      );
    });

    for (final (width, scale) in [(360.0, 1.0), (800.0, 1.3)]) {
      testWidgets('stays at the right at $width dp and $scale text', (
        tester,
      ) async {
        await pumpSized(tester, width: width, textScale: scale);

        expect(
          tester.getTopLeft(find.text('badge')).dx,
          greaterThan(tester.getTopLeft(find.text('Pendiente')).dx),
        );
        expect(
          tester.getTopLeft(find.text('badge')).dy,
          lessThan(tester.getBottomLeft(find.text('Siembra · Lote 1')).dy),
        );
      });
    }
  });
}
