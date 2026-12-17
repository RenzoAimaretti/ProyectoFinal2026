import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/reports/daily_report_form_view_model.dart';
import 'package:mobile/data/services/system_clock.dart';
import 'package:mobile/domain/models/catalogs.dart';
import 'package:mobile/domain/models/daily_report.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/task.dart';
import 'package:mobile/domain/usecases/add_photo_usecase.dart';
import 'package:mobile/domain/usecases/create_daily_report_usecase.dart';
import 'package:mobile/domain/validation/recipe_requirement.dart';

import '../../domain/usecases/fakes.dart';
import '../photo_picker_fakes.dart';

void main() {
  late FakeDailyReportRepository reportRepo;
  late FakeRecipeReader recipeReader;
  late FakeTaskReader taskReader;
  late FakeInputReader inputReader;
  late FakeLotReader lotReader;
  late FakeLaborTypeReader laborTypeReader;
  late FakeLaborTypeCategoryReader laborTypeCategoryReader;
  late FakePhotoRepository photoRepo;
  late FakePhotoStorageRepository photoStorage;
  late FakePhotoPicker photoPicker;
  late DailyReportFormViewModel Function() newSut;
  late DailyReportFormViewModel sut;

  setUp(() {
    photoRepo = FakePhotoRepository();
    reportRepo = FakeDailyReportRepository(photos: photoRepo);
    recipeReader = FakeRecipeReader();
    taskReader = FakeTaskReader();
    inputReader = FakeInputReader();
    lotReader = FakeLotReader();
    laborTypeReader = FakeLaborTypeReader();
    laborTypeCategoryReader = FakeLaborTypeCategoryReader();
    photoStorage = FakePhotoStorageRepository();
    photoPicker = FakePhotoPicker();

    final createUseCase = CreateDailyReportUseCase(
      reportRepo,
      recipeReader,
      taskReader,
      const SystemClock(),
    );
    final addPhotoUseCase = AddPhotoUseCase(photoRepo, photoStorage);

    newSut = () => DailyReportFormViewModel(
      createUseCase: createUseCase,
      inputReader: inputReader,
      lotReader: lotReader,
      laborTypeReader: laborTypeReader,
      laborTypeCategoryReader: laborTypeCategoryReader,
      recipeRequirement: RecipeRequirement(recipeReader),
      addPhotoUseCase: addPhotoUseCase,
      photoPickerService: photoPicker,
    );
    sut = newSut();
  });

  group('H23 — R009 checked when the load starts', () {
    const task = Task(
      id: 'task-1',
      lotId: 'lot-1',
      laborTypeId: 'labor-1',
      status: TaskStatus.PENDING,
      lotName: 'Lote N°1',
    );

    test('a lot without a recipe blocks the load and names the lot',
        () async {
      await sut.checkRecipe(task);

      expect(
        sut.recipeBlockMessage,
        'Lote N°1 no tiene una receta agronómica asociada',
      );
    });

    test('a lot with a recipe does not block the load', () async {
      recipeReader.seedRecipe(Recipe(
        id: 'recipe-1',
        lotId: 'lot-1',
        date: DateTime(2026),
        status: 'ACTIVE',
        createdAt: DateTime(2026),
        updatedAt: DateTime(2026),
      ));

      await sut.checkRecipe(task);

      expect(sut.recipeBlockMessage, isNull);
    });

    test('a new view model (next opening of the form) starts without the '
        'previous block (H50)', () async {
      await sut.checkRecipe(task);
      expect(sut.recipeBlockMessage, isNotNull);

      expect(newSut().recipeBlockMessage, isNull);
    });

    test('a check that ends after the form closed does not notify (H50)',
        () async {
      var notified = 0;
      sut.addListener(() => notified++);

      final check = sut.checkRecipe(task);
      sut.dispose();
      await check;

      expect(notified, 0);
      expect(sut.recipeBlockMessage, isNull);
    });
  });

  test('empty labour set keeps inputs compatible', () async {
    inputReader.seed(Input(
      id: 'i', name: 'Urea', unit: 'KG', categoryId: 'fertilizante',
      active: true, createdAt: DateTime(2026), updatedAt: DateTime(2026),
      version: 1, deleted: false,
    ));
    final choices = await sut.watchInputChoices('labor-cosecha').first;
    expect(choices.single.compatible, isTrue);
  });

  test('null category stays compatible even for restricted labour', () async {
    laborTypeCategoryReader.categories['labor-siembra'] = {'semilla'};
    inputReader.seed(Input(
      id: 'i', name: 'Desconocido', unit: 'KG',
      active: true, createdAt: DateTime(2026), updatedAt: DateTime(2026),
      version: 1, deleted: false,
    ));
    final choices = await sut.watchInputChoices('labor-siembra').first;
    expect(choices.single.compatible, isTrue);
  });

  test('out-of-set input remains listed but marked incompatible', () async {
    laborTypeCategoryReader.categories['labor-siembra'] = {'semilla'};
    inputReader.seed(Input(
      id: 'i', name: 'Urea', unit: 'KG', categoryId: 'fertilizante',
      active: true, createdAt: DateTime(2026), updatedAt: DateTime(2026),
      version: 1, deleted: false,
    ));
    final choices = await sut.watchInputChoices('labor-siembra').first;
    expect(choices.single.input.id, 'i');
    expect(choices.single.compatible, isFalse);
  });

  test('inputs expone el stream de insumos', () async {
    final inputs = await sut.inputs.first;
    expect(inputs, isEmpty);
  });

  test('lotName y laborName resuelven nombres del catálogo (o caen al id)',
      () async {
    lotReader.seed(Lot(
      id: 'l-1',
      farmId: 'f-1',
      name: 'Lote 14',
      area: 50.0,
      active: true,
      createdAt: DateTime(2026, 1, 1),
      updatedAt: DateTime(2026, 1, 1),
      version: 1,
      deleted: false,
    ));
    laborTypeReader.seed(LaborType(
      id: 'labor-1',
      name: 'Fumigación',
      createdAt: DateTime(2026, 1, 1),
      updatedAt: DateTime(2026, 1, 1),
      version: 1,
      deleted: false,
    ));

    expect(await sut.lotName('l-1'), 'Lote 14');
    expect(await sut.laborName('labor-1'), 'Fumigación');
    expect(await sut.lotName('inexistente'), 'inexistente');
  });

  test('setPickedPhotos keeps the paths; a new view model (next opening) '
      'starts without photos (H50)', () {
    sut.setPickedPhotos(['/tmp/foto.jpg']);
    expect(sut.pickedPhotoPaths, ['/tmp/foto.jpg']);

    final next = newSut();
    expect(next.pickedPhotoPaths, isEmpty);
    expect(next.isSaving, isFalse);
  });

  test('create delega al use case (hereda lote/labor de la tarea) y persiste fotos',
      () async {
    taskReader.seed(Task(
      id: 'task-1',
      lotId: 'l-1',
      laborTypeId: 'labor-1',
      status: TaskStatus.PENDING,
    ));
    recipeReader.seedRecipe(Recipe(
      id: 'rec-1',
      lotId: 'l-1',
      date: DateTime(2026, 1, 1),
      status: 'ACTIVE',
      createdAt: DateTime(2026, 1, 1),
      updatedAt: DateTime(2026, 1, 1),
    ));
    sut.setPickedPhotos(['/tmp/foto_cosecha.jpg']);

    await sut.create(
      operatorId: 'op-1',
      companyId: 'comp-1',
      taskId: 'task-1',
      date: DateTime(2026, 6, 15),
      hectares: 15.0,
      hours: 6.0,
      items: [
        const DailyReportItem(inputId: 'inp-1', quantity: 30, unit: 'L'),
      ],
    );

    final reports = reportRepo.reports;
    expect(reports, hasLength(1));
    expect(reports.first.lotId, 'l-1');
    expect(reports.first.laborTypeId, 'labor-1');
    expect(reports.first.taskId, 'task-1');

    final photos = await photoRepo
        .watchByEntity(PhotoEntityType.DAILY_REPORT, reports.first.id!)
        .first;
    expect(photos, hasLength(1));
    expect(photos.first.entityType, PhotoEntityType.DAILY_REPORT);

    expect(sut.pickedPhotoPaths, isEmpty);
    expect(sut.isSaving, isFalse);
  });
  group('H40: saving with photos is atomic', () {
    void seedTaskWithRecipe() {
      taskReader.seed(Task(
        id: 'task-1',
        lotId: 'l-1',
        laborTypeId: 'labor-1',
        status: TaskStatus.PENDING,
      ));
      recipeReader.seedRecipe(Recipe(
        id: 'rec-1',
        lotId: 'l-1',
        date: DateTime(2026, 1, 1),
        status: 'ACTIVE',
        createdAt: DateTime(2026, 1, 1),
        updatedAt: DateTime(2026, 1, 1),
      ));
    }

    Future<void> save() => sut.create(
          operatorId: 'op-1',
          companyId: 'comp-1',
          taskId: 'task-1',
          date: DateTime(2026, 6, 15),
          hectares: 15.0,
          hours: 6.0,
          items: const [
            DailyReportItem(inputId: 'inp-1', quantity: 30, unit: 'L'),
          ],
        );

    test('a failed photo copy leaves no report, no photo and no copied file',
        () async {
      seedTaskWithRecipe();
      sut.setPickedPhotos(['/tmp/a.jpg', '/tmp/b.jpg']);
      photoStorage.copyErrors['/tmp/b.jpg'] =
          const FileSystemException('No space left on device');

      await expectLater(save(), throwsA(isA<FileSystemException>()));

      expect(reportRepo.reports, isEmpty);
      expect(await photoRepo.countByEntity(PhotoEntityType.DAILY_REPORT, 'dr-1'),
          0);
      expect(photoStorage.copiedPaths, hasLength(1));
      expect(photoStorage.remainingPaths, isEmpty);
      // The form keeps its photos so the user can retry.
      expect(sut.pickedPhotoPaths, ['/tmp/a.jpg', '/tmp/b.jpg']);
      expect(sut.isSaving, isFalse);
    });

    test('Guardar again after a failure saves exactly one report', () async {
      seedTaskWithRecipe();
      sut.setPickedPhotos(['/tmp/a.jpg', '/tmp/b.jpg']);
      photoStorage.copyErrors['/tmp/b.jpg'] =
          const FileSystemException('No space left on device');
      await expectLater(save(), throwsA(isA<FileSystemException>()));

      photoStorage.copyErrors.clear();
      await save();

      expect(reportRepo.reports, hasLength(1));
      final photos = await photoRepo
          .watchByEntity(
              PhotoEntityType.DAILY_REPORT, reportRepo.reports.single.id!)
          .first;
      expect(photos.map((p) => p.orderIndex), [0, 1]);
      expect(photoStorage.remainingPaths, photos.map((p) => p.localPath));
      expect(sut.pickedPhotoPaths, isEmpty);
    });
  });
}
