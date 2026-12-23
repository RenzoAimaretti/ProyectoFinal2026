import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/repositories/photo_picker.dart';
import 'package:mobile/presentation/components/photos/photo_picker_grid.dart';

import '../../../app/photo_picker_fakes.dart';

void main() {
  late FakePhotoPicker picker;
  late List<List<String>> changes;

  setUp(() {
    picker = FakePhotoPicker();
    changes = [];
  });

  Future<void> pumpGrid(WidgetTester tester, {PhotoPicker? photoPicker}) {
    return tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PhotoPickerGrid(
            photoPickerService: photoPicker,
            onPathsChanged: changes.add,
          ),
        ),
      ),
    );
  }

  Future<void> pickFrom(WidgetTester tester, String source) async {
    await tester.tap(find.byIcon(Icons.add_a_photo_outlined));
    await tester.pumpAndSettle();
    await tester.tap(find.text(source));
    await tester.pumpAndSettle();
  }

  testWidgets('adds the picked photo and reports the new paths', (
    tester,
  ) async {
    picker.galleryResult = '/tmp/a.jpg';
    await pumpGrid(tester, photoPicker: picker);

    await pickFrom(tester, 'Galería');

    expect(picker.galleryCalls, 1);
    expect(changes, [
      ['/tmp/a.jpg'],
    ]);
    expect(find.text('1/5'), findsOneWidget);
  });

  testWidgets('a cancelled pick changes nothing', (tester) async {
    await pumpGrid(tester, photoPicker: picker);

    await pickFrom(tester, 'Cámara');

    expect(picker.cameraCalls, 1);
    expect(changes, isEmpty);
    expect(find.text('0/5'), findsOneWidget);
  });

  testWidgets('a denied permission shows a Spanish message, not an error', (
    tester,
  ) async {
    picker.error = const PhotoPickFailure(permissionDenied: true);
    await pumpGrid(tester, photoPicker: picker);

    await pickFrom(tester, 'Cámara');

    expect(tester.takeException(), isNull);
    expect(
      find.text(
        'No hay permiso para usar la cámara. '
        'Se puede habilitar desde los ajustes del teléfono.',
      ),
      findsOneWidget,
    );
    expect(changes, isEmpty);
    expect(find.text('0/5'), findsOneWidget);
  });

  testWidgets('any other picker failure shows a generic Spanish message', (
    tester,
  ) async {
    picker.error = StateError('plugin crashed');
    await pumpGrid(tester, photoPicker: picker);

    await pickFrom(tester, 'Galería');

    expect(tester.takeException(), isNull);
    expect(
      find.text('No se pudo obtener la foto. Intentá de nuevo.'),
      findsOneWidget,
    );
    expect(changes, isEmpty);
  });

  for (final message in [
    'Solo se pueden adjuntar fotos JPG, PNG o WEBP.',
    'La foto supera los 6 MB. Elegí otra.',
  ]) {
    testWidgets('a rejected photo is not added and shows "$message"', (
      tester,
    ) async {
      picker.error = InvalidPhotoFileException(message);
      await pumpGrid(tester, photoPicker: picker);

      await pickFrom(tester, 'Galería');

      expect(tester.takeException(), isNull);
      expect(find.text(message), findsOneWidget);
      expect(changes, isEmpty);
      expect(find.text('0/5'), findsOneWidget);
    });
  }

  testWidgets('without an injected picker the add tile is disabled', (
    tester,
  ) async {
    await pumpGrid(tester);

    await tester.tap(find.byIcon(Icons.add_a_photo_outlined));
    await tester.pumpAndSettle();

    expect(find.text('Cámara'), findsNothing);
  });

  testWidgets('H82: the add and remove buttons have a name for screen readers', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    picker.galleryResult = '/tmp/a.jpg';
    await pumpGrid(tester, photoPicker: picker);

    expect(
      tester.getSemantics(find.bySemanticsLabel('Agregar foto')),
      isSemantics(isButton: true, isEnabled: true, hasTapAction: true),
    );

    await pickFrom(tester, 'Galería');

    expect(
      tester.getSemantics(find.bySemanticsLabel('Quitar foto')),
      isSemantics(isButton: true, hasTapAction: true),
    );
    semantics.dispose();
  });
}
