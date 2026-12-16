import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/usecases/add_photo_usecase.dart';

import 'fakes.dart';

void main() {
  late FakePhotoRepository photoRepo;
  late FakePhotoStorageRepository storage;
  late AddPhotoUseCase sut;

  setUp(() {
    photoRepo = FakePhotoRepository();
    storage = FakePhotoStorageRepository();
    sut = AddPhotoUseCase(photoRepo, storage);
  });

  test('adjunta foto con menos de 5 existentes → copia y persiste', () async {
    final photo = await sut.execute(
      entityType: PhotoEntityType.DAILY_REPORT,
      entityId: 'dr-1',
      sourcePath: '/tmp/photo.jpg',
    );

    expect(photo.localPath, contains('photo.jpg'));
    expect(storage.copiedPaths, hasLength(1));
  });

  test('R008: 5 fotos existentes → MaxPhotosExceededException', () async {
    // Precargar 5 fotos.
    for (var i = 0; i < 5; i++) {
      await sut.execute(
        entityType: PhotoEntityType.DAILY_REPORT,
        entityId: 'dr-1',
        sourcePath: '/tmp/photo$i.jpg',
      );
    }

    // La 6.ª debe fallar.
    expect(
      () => sut.execute(
        entityType: PhotoEntityType.DAILY_REPORT,
        entityId: 'dr-1',
        sourcePath: '/tmp/photo6.jpg',
      ),
      throwsA(isA<MaxPhotosExceededException>()),
    );
  });

  test('fotos de entidades distintas no se cuentan juntas', () async {
    // 5 fotos de dr-1.
    for (var i = 0; i < 5; i++) {
      await sut.execute(
        entityType: PhotoEntityType.DAILY_REPORT,
        entityId: 'dr-1',
        sourcePath: '/tmp/photo$i.jpg',
      );
    }

    // dr-2 puede recibir fotos independientemente.
    final photo = await sut.execute(
      entityType: PhotoEntityType.DAILY_REPORT,
      entityId: 'dr-2',
      sourcePath: '/tmp/extra.jpg',
    );
    expect(photo.entityId, 'dr-2');
  });
  test('H41: a failed photo row deletes the copied file', () async {
    photoRepo.addError = StateError('database is locked');

    await expectLater(
      sut.execute(
        entityType: PhotoEntityType.DAILY_REPORT,
        entityId: 'dr-1',
        sourcePath: '/tmp/photo.jpg',
      ),
      throwsA(isA<StateError>()),
    );

    expect(storage.copiedPaths, hasLength(1));
    expect(storage.remainingPaths, isEmpty);
  });
  group('H40: attachToNewEntity', () {
    test('copies the photos and saves the owner with the stored paths',
        () async {
      List<String>? saved;

      final result = await sut.attachToNewEntity(
        entityType: PhotoEntityType.RECEPTION,
        sourcePaths: const ['/tmp/a.jpg', '/tmp/b.jpg'],
        saveOwner: (storedPaths) async {
          saved = storedPaths;
          return 'rec-1';
        },
      );

      expect(result, 'rec-1');
      expect(saved, storage.copiedPaths);
      expect(saved, hasLength(2));
      expect(storage.deletedPaths, isEmpty);
    });

    test('a failed copy deletes the copies made and never saves the owner',
        () async {
      storage.copyErrors['/tmp/b.jpg'] = StateError('No space left on device');
      var saveCalls = 0;

      await expectLater(
        sut.attachToNewEntity(
          entityType: PhotoEntityType.DAILY_REPORT,
          sourcePaths: const ['/tmp/a.jpg', '/tmp/b.jpg', '/tmp/c.jpg'],
          saveOwner: (_) async => saveCalls++,
        ),
        throwsA(isA<StateError>()),
      );

      expect(saveCalls, 0);
      expect(storage.copiedPaths, hasLength(1));
      expect(storage.remainingPaths, isEmpty);
    });

    test('a failed save deletes every copied file and rethrows', () async {
      await expectLater(
        sut.attachToNewEntity<String>(
          entityType: PhotoEntityType.DAILY_REPORT,
          sourcePaths: const ['/tmp/a.jpg', '/tmp/b.jpg'],
          saveOwner: (_) async => throw StateError('database is locked'),
        ),
        throwsA(isA<StateError>()),
      );

      expect(storage.copiedPaths, hasLength(2));
      expect(storage.remainingPaths, isEmpty);
    });

    test('R008: more than 5 photos fails before copying anything', () async {
      var saveCalls = 0;

      await expectLater(
        sut.attachToNewEntity(
          entityType: PhotoEntityType.DAILY_REPORT,
          sourcePaths: [for (var i = 0; i < 6; i++) '/tmp/$i.jpg'],
          saveOwner: (_) async => saveCalls++,
        ),
        throwsA(isA<MaxPhotosExceededException>()),
      );

      expect(saveCalls, 0);
      expect(storage.copiedPaths, isEmpty);
    });
  });
}
