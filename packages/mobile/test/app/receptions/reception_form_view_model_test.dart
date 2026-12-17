import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/receptions/reception_form_view_model.dart';
import 'package:mobile/data/services/system_clock.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/reception.dart';
import 'package:mobile/domain/usecases/add_photo_usecase.dart';
import 'package:mobile/domain/usecases/create_reception_usecase.dart';

import '../../domain/usecases/fakes.dart';
import '../photo_picker_fakes.dart';

void main() {
  late FakeReceptionRepository receptionRepo;
  late FakeClientReader clientReader;
  late FakeInputReader inputReader;
  late FakePhotoRepository photoRepo;
  late FakePhotoStorageRepository photoStorage;
  late FakePhotoPicker photoPicker;
  late ReceptionFormViewModel Function(String operatorId) newSut;
  late ReceptionFormViewModel sut;

  setUp(() {
    photoRepo = FakePhotoRepository();
    receptionRepo = FakeReceptionRepository(photos: photoRepo);
    clientReader = FakeClientReader();
    inputReader = FakeInputReader();
    photoStorage = FakePhotoStorageRepository();
    photoPicker = FakePhotoPicker();

    final createUseCase = CreateReceptionUseCase(receptionRepo, const SystemClock());
    final addPhotoUseCase = AddPhotoUseCase(photoRepo, photoStorage);

    newSut = (operatorId) => ReceptionFormViewModel(
      createUseCase: createUseCase,
      operatorId: operatorId,
      clientReader: clientReader,
      inputReader: inputReader,
      addPhotoUseCase: addPhotoUseCase,
      photoPickerService: photoPicker,
    );
    sut = newSut('op-1');
  });

  test('clients e inputs exponen streams de sus respectivos readers', () async {
    final clients = await sut.clients.first;
    expect(clients, isEmpty);

    final inputs = await sut.inputs.first;
    expect(inputs, isEmpty);
  });

  test('setPickedPhotos actualiza rutas y notifica listeners', () {
    final notifications = <int>[];
    sut.addListener(() => notifications.add(sut.pickedPhotoPaths.length));

    sut.setPickedPhotos(['/tmp/photo1.jpg', '/tmp/photo2.jpg']);

    expect(sut.pickedPhotoPaths, ['/tmp/photo1.jpg', '/tmp/photo2.jpg']);
    expect(notifications, contains(2));
  });

  test('a new view model (next opening of the form) starts without photos '
      'and not saving (H50)', () {
    sut.setPickedPhotos(['/tmp/photo1.jpg']);
    expect(sut.pickedPhotoPaths, isNotEmpty);

    final next = newSut('op-1');

    expect(next.pickedPhotoPaths, isEmpty);
    expect(next.isSaving, isFalse);
  });

  test('create stores the operator the view model was built with (H50)',
      () async {
    sut = newSut('operator-2');
    await sut.create(
      clientId: 'client-1',
      date: DateTime(2026, 6, 15),
      items: const [
        ReceptionItem(inputId: 'input-1', quantity: 50.0, unit: 'L'),
      ],
    );

    expect(sut.operatorId, 'operator-2');
    final stored = await receptionRepo.watchAll().first;
    expect(stored.single.operatorId, 'operator-2');
  });

  test('create delega a use case, persiste fotos y limpia temporales', () async {
    sut.setPickedPhotos(['/tmp/remito.jpg']);

    final items = [
      const ReceptionItem(inputId: 'input-1', quantity: 50.0, unit: 'L'),
    ];

    await sut.create(
      clientId: 'client-1',
      date: DateTime(2026, 6, 15),
      items: items,
    );

    // Reception se creó en repo.
    final pending = await receptionRepo.watchPending().first;
    expect(pending, hasLength(1));
    expect(pending.first.clientId, 'client-1');

    // Foto se persistió en repo de fotos.
    final photos = await photoRepo.watchByEntity(
      PhotoEntityType.reception,
      pending.first.id!,
    ).first;
    expect(photos, hasLength(1));
    expect(photos.first.entityType, PhotoEntityType.reception);

    // Temporales limpiados.
    expect(sut.pickedPhotoPaths, isEmpty);
    expect(sut.isSaving, isFalse);
  });
  group('H40: saving with photos is atomic', () {
    Future<void> save() => sut.create(
          clientId: 'client-1',
          date: DateTime(2026, 6, 15),
          items: const [
            ReceptionItem(inputId: 'input-1', quantity: 50.0, unit: 'L'),
          ],
        );

    test('a failed photo copy leaves no reception, no photo and no copied file',
        () async {
      sut.setPickedPhotos(['/tmp/a.jpg', '/tmp/b.jpg']);
      photoStorage.copyErrors['/tmp/b.jpg'] =
          const FileSystemException('No space left on device');

      await expectLater(save(), throwsA(isA<FileSystemException>()));

      expect(await receptionRepo.watchAll().first, isEmpty);
      expect(await photoRepo.countByEntity(PhotoEntityType.reception, 'rec-1'),
          0);
      expect(photoStorage.copiedPaths, hasLength(1));
      expect(photoStorage.remainingPaths, isEmpty);
      expect(sut.pickedPhotoPaths, ['/tmp/a.jpg', '/tmp/b.jpg']);
      expect(sut.isSaving, isFalse);
    });

    test('Guardar again after a failure saves exactly one reception', () async {
      sut.setPickedPhotos(['/tmp/a.jpg', '/tmp/b.jpg']);
      photoStorage.copyErrors['/tmp/b.jpg'] =
          const FileSystemException('No space left on device');
      await expectLater(save(), throwsA(isA<FileSystemException>()));

      photoStorage.copyErrors.clear();
      await save();

      final receptions = await receptionRepo.watchAll().first;
      expect(receptions, hasLength(1));
      final photos = await photoRepo
          .watchByEntity(PhotoEntityType.reception, receptions.single.id!)
          .first;
      expect(photos.map((p) => p.orderIndex), [0, 1]);
      expect(photoStorage.remainingPaths, photos.map((p) => p.localPath));
      expect(sut.pickedPhotoPaths, isEmpty);
    });
  });
}
