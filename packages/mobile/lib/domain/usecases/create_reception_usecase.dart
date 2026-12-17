import 'dart:async';

import '../models/enums.dart';
import '../models/reception.dart';
import '../errors.dart';
import '../repositories/reception_repository.dart';
import '../services/clock.dart';
import '../validation/item_quantity_rule.dart';
import '../validation/work_date_rule.dart';

/// CUU06: crea una recepción (cabecera + ítems) con estado inicial
/// [ReceptionStatus.PENDING_VALIDATION], a nombre del operario de la sesión
/// (el handler de sync no envía la recepción de otro usuario).
class CreateReceptionUseCase {
  CreateReceptionUseCase(this._repository, this._clock);

  final ReceptionRepository _repository;
  final Clock _clock;

  Future<String> execute({
    required String operatorId,
    required String clientId,
    required DateTime date,
    required List<ReceptionItem> items,
    List<String> photoPaths = const [],
  }) async {
    // Cada ítem de la recepción debe tener cantidad mayor a cero (la misma
    // regla que el formulario y el parte diario, H45).
    checkItemQuantities([for (final item in items) item.quantity]);

    // The goods were already received: a future date is rejected, like every
    // other record (C1, H78).
    if (isAfterToday(date, now: _clock.now())) {
      throw const InvalidReceptionException('La fecha no puede ser futura.');
    }

    final reception = Reception(
      operatorId: operatorId,
      clientId: clientId,
      date: date,
      status: ReceptionStatus.PENDING_VALIDATION,
    );

    // [photoPaths] are files already copied to app storage (see
    // `AddPhotoUseCase.attachToNewEntity`): the reception and its photo rows
    // are saved in one transaction (R008, H40).
    return _repository.createWithPhotos(reception, items, photoPaths);
  }
}
