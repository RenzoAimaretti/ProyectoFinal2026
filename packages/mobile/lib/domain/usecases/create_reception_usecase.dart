import 'dart:async';

import '../models/enums.dart';
import '../models/reception.dart';
import '../repositories/reception_repository.dart';
import '../validation/item_quantity_rule.dart';

/// CUU06: crea una recepción (cabecera + ítems) con estado inicial
/// [ReceptionStatus.PENDING_VALIDATION], a nombre del operario de la sesión
/// (el handler de sync no envía la recepción de otro usuario).
class CreateReceptionUseCase {
  CreateReceptionUseCase(this._repository);

  final ReceptionRepository _repository;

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
