import 'dart:async';

import '../errors.dart';
import '../models/daily_report.dart';
import '../models/enums.dart';
import '../repositories/daily_report_repository.dart';
import '../repositories/recipe_reader.dart';
import '../repositories/task_reader.dart';
import '../services/clock.dart';
import '../validation/daily_report_rules.dart';
import '../validation/recipe_requirement.dart';

/// CUU05: crea un parte diario (cabecera + ítems) con estado inicial
/// [DailyReportStatus.PENDING_APPROVAL]. El parte nace de una [Task] (R007):
/// hereda `lotId`/`laborTypeId` de ella y bloquea la carga si el lote no tiene
/// receta agronómica (R009).
class CreateDailyReportUseCase {
  CreateDailyReportUseCase(
    this._repository,
    RecipeReader recipeReader,
    this._taskReader,
    this._clock,
  ) : _recipeRequirement = RecipeRequirement(recipeReader);

  final DailyReportRepository _repository;
  final RecipeRequirement _recipeRequirement;
  final TaskReader _taskReader;
  final Clock _clock;

  Future<String> execute({
    required String operatorId,
    required String companyId,
    required String taskId,
    required DateTime date,
    required double hectares,
    required double hours,
    required List<DailyReportItem> items,
    List<String> photoPaths = const [],
  }) async {
    // R007: el parte hereda lote y labor de la tarea referenciada.
    final task = await _taskReader.getById(taskId);
    if (task == null) {
      throw TaskNotFoundException(taskId);
    }
    final lotId = task.lotId;
    final laborTypeId = task.laborTypeId;

    // R009: sin receta agronómica no se habilita la carga del parte. El
    // asistente ya lo avisa al abrirse; acá se vuelve a exigir (H23).
    await _recipeRequirement.ensureFor(task);

    // Las mismas reglas que el asistente aplica paso a paso (H45): fecha no
    // futura, jornada con hectáreas y horas > 0, al menos un insumo y
    // cantidades > 0.
    DailyReportRules.checkDate(date, now: _clock.now());
    DailyReportRules.checkWork(hectares: hectares, hours: hours);
    DailyReportRules.checkItems([for (final item in items) item.quantity]);

    final report = DailyReport(
      operatorId: operatorId,
      companyId: companyId,
      taskId: taskId,
      lotId: lotId,
      laborTypeId: laborTypeId,
      date: date,
      hectares: hectares,
      hours: hours,
      status: DailyReportStatus.PENDING_APPROVAL,
    );

    // [photoPaths] are files already copied to app storage (see
    // `AddPhotoUseCase.attachToNewEntity`): the report and its photo rows are
    // saved in one transaction (R008, H40).
    return _repository.createWithPhotos(report, items, photoPaths);
  }
}
