import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../domain/models/catalogs.dart';
import '../../domain/models/daily_report.dart';
import '../../domain/errors.dart';
import '../../domain/models/enums.dart';
import '../../domain/models/input_compatibility.dart';
import '../../domain/models/task.dart';
import '../../domain/repositories/input_reader.dart';
import '../../domain/repositories/labor_type_reader.dart';
import '../../domain/repositories/labor_type_category_reader.dart';
import '../../domain/repositories/lot_reader.dart';
import '../../domain/repositories/photo_picker.dart';
import '../../domain/usecases/add_photo_usecase.dart';
import '../../domain/usecases/create_daily_report_usecase.dart';
import '../../domain/validation/recipe_requirement.dart';

/// ViewModel del formulario de alta de parte diario (CUU05).
///
/// El parte nace de una [Task] (R007): recibe `taskId` y el use case hereda
/// `lotId`/`laborTypeId` de la tarea y valida R009 (receta previa) internamente.
/// La firma (`companyId`) llega por parámetro desde el selector global, por lo
/// que el formulario ya NO expone dropdown de firma ni cascada de selección.
///
/// Solo conserva los insumos (editor), la resolución de nombres de lote/labor
/// para el encabezado de resumen, y el flujo de fotos.
class DailyReportFormViewModel extends ChangeNotifier {
  DailyReportFormViewModel({
    required CreateDailyReportUseCase createUseCase,
    required InputReader inputReader,
    required LotReader lotReader,
    required LaborTypeReader laborTypeReader,
    required LaborTypeCategoryReader laborTypeCategoryReader,
    required RecipeRequirement recipeRequirement,
    required AddPhotoUseCase addPhotoUseCase,
    required PhotoPicker photoPickerService,
  })  : _createUseCase = createUseCase,
        _inputReader = inputReader,
        _lotReader = lotReader,
        _laborTypeReader = laborTypeReader,
        _laborTypeCategoryReader = laborTypeCategoryReader,
        _recipeRequirement = recipeRequirement,
        _addPhotoUseCase = addPhotoUseCase,
        _photoPickerService = photoPickerService;

  final CreateDailyReportUseCase _createUseCase;
  final InputReader _inputReader;
  final LotReader _lotReader;
  final LaborTypeReader _laborTypeReader;
  final LaborTypeCategoryReader _laborTypeCategoryReader;
  final RecipeRequirement _recipeRequirement;
  final AddPhotoUseCase _addPhotoUseCase;
  final PhotoPicker _photoPickerService;

  // ── Catálogos (streams de drift) ────────────────────────────────────────

  Stream<List<Input>> get inputs => _inputReader.watchAll();

  /// Keeps every choice; the flag is advisory, never a save constraint.
  Stream<List<({Input input, bool compatible})>> watchInputChoices(
    String laborTypeId,
  ) {
    late StreamController<List<({Input input, bool compatible})>> controller;
    StreamSubscription<List<Input>>? inputsSubscription;
    StreamSubscription<Set<String>>? categoriesSubscription;
    List<Input>? currentInputs;
    Set<String>? currentCategories;

    void emit() {
      if (currentInputs == null || currentCategories == null) return;
      controller.add([
        for (final input in currentInputs!)
          (input: input,
           compatible: isInputCompatible(input.categoryId, currentCategories!)),
      ]);
    }

    controller = StreamController<List<({Input input, bool compatible})>>(
      onListen: () {
        inputsSubscription = _inputReader.watchAll().listen((value) {
          currentInputs = value;
          emit();
        }, onError: controller.addError);
        categoriesSubscription = _laborTypeCategoryReader
            .watchCategoryIds(laborTypeId)
            .listen((value) {
          currentCategories = value;
          emit();
        }, onError: controller.addError);
      },
      onCancel: () async {
        await inputsSubscription?.cancel();
        await categoriesSubscription?.cancel();
      },
    );
    return controller.stream;
  }

  /// Nombre del lote para el encabezado de resumen (cae al id si no resuelve).
  Future<String> lotName(String lotId) async =>
      (await _lotReader.getById(lotId))?.name ?? lotId;

  /// Nombre de la labor para el encabezado de resumen (cae al id si no resuelve).
  Future<String> laborName(String laborTypeId) async =>
      (await _laborTypeReader.getById(laborTypeId))?.name ?? laborTypeId;

  // ── R009: receta del lote al iniciar la carga (H23) ─────────────────────

  String? _recipeBlockMessage;

  /// Why the load cannot start on the current task (its lot has no agronomic
  /// recipe, R009), or null when it can. The save checks it again.
  String? get recipeBlockMessage => _recipeBlockMessage;

  /// Checks R009 for [task] when the operator starts the load, so the wizard
  /// blocks it right away instead of on Guardar (H23).
  Future<void> checkRecipe(Task task) async {
    String? message;
    try {
      await _recipeRequirement.ensureFor(task);
    } on LotWithoutRecipeException catch (error) {
      message = error.message;
    }
    if (message == _recipeBlockMessage) return;
    _recipeBlockMessage = message;
    notifyListeners();
  }

  // ── Fotos (se persisten al confirmar) ───────────────────────────────────

  final List<String> _pickedPhotoPaths = [];

  /// Rutas de fotos ya capturadas (archivos temporales del picker).
  List<String> get pickedPhotoPaths => List.unmodifiable(_pickedPhotoPaths);

  /// Photo source port, exposed so `PhotoPickerGrid` uses it without the
  /// view creating one.
  PhotoPicker get photoPickerService => _photoPickerService;

  void setPickedPhotos(List<String> paths) {
    _pickedPhotoPaths
      ..clear()
      ..addAll(paths);
    notifyListeners();
  }

  /// Restablece el estado transitorio (fotos capturadas y flag de guardado)
  /// al abrir una instancia nueva del formulario, para no arrastrar fotos de
  /// un intento previo cancelado.
  void reset() {
    _pickedPhotoPaths.clear();
    _isSaving = false;
    _recipeBlockMessage = null;
    notifyListeners();
  }

  // ── Alta del parte ──────────────────────────────────────────────────────

  bool _isSaving = false;
  bool get isSaving => _isSaving;

  /// Crea el parte (delega validaciones a [CreateDailyReportUseCase], que
  /// hereda lote/labor de la tarea y valida R009) junto con las fotos
  /// capturadas (R008). Todo se guarda o nada (H40): si falla, el formulario
  /// conserva sus fotos y volver a guardar no duplica el parte.
  Future<void> create({
    required String operatorId,
    required String companyId,
    required String taskId,
    required DateTime date,
    required double hectares,
    required double hours,
    required List<DailyReportItem> items,
  }) async {
    _isSaving = true;
    notifyListeners();

    try {
      await _addPhotoUseCase.attachToNewEntity(
        entityType: PhotoEntityType.DAILY_REPORT,
        sourcePaths: List.of(_pickedPhotoPaths),
        saveOwner: (photoPaths) => _createUseCase.execute(
          operatorId: operatorId,
          companyId: companyId,
          taskId: taskId,
          date: date,
          hectares: hectares,
          hours: hours,
          items: items,
          photoPaths: photoPaths,
        ),
      );

      _pickedPhotoPaths.clear();
    } finally {
      _isSaving = false;
      notifyListeners();
    }
  }
}
