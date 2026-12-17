import 'dart:async';

import '../models/reception.dart';
import '../models/reception_summary.dart';

/// Persistencia de recepciones de insumos (CUU06). Solo lectura en el móvil:
/// la validación es una responsabilidad del backend (CUU06 read-only).
abstract class ReceptionRepository {
  /// Crea cabecera + ítems en una única transacción y devuelve el `id`
  /// generado. Equivale a [createWithPhotos] sin fotos.
  Future<String> create(Reception reception, List<ReceptionItem> items);

  /// Creates the reception, its items, its sync queue row and one photo row
  /// per already stored file in [photoPaths] (`orderIndex` = position, R008)
  /// in a single transaction, and returns the generated id. Either everything
  /// is saved or nothing is, so a failed save can be retried without leaving
  /// a duplicate (H40).
  Future<String> createWithPhotos(
    Reception reception,
    List<ReceptionItem> items,
    List<String> photoPaths,
  );

  /// Todas las recepciones (sin filtro de estado), ordenadas por fecha desc.
  Stream<List<Reception>> watchAll();

  /// Recepciones con `clientName` resuelto para listados (D2).
  Stream<List<ReceptionSummary>> watchSummaries();
}
