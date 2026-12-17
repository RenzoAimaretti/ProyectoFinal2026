import 'dart:async';

import '../../domain/models/rejected_sync_item.dart';
import '../../domain/usecases/discard_rejected_sync_usecase.dart';
import '../../domain/usecases/retry_rejected_sync_usecase.dart';
import '../../domain/usecases/watch_rejected_sync_usecase.dart';

/// ViewModel of "Envíos con error": the records the server rejected and the
/// two actions per record (Reintentar, Descartar). The record is not edited.
class RejectedSyncViewModel {
  RejectedSyncViewModel({
    required WatchRejectedSyncUseCase watchUseCase,
    required RetryRejectedSyncUseCase retryUseCase,
    required DiscardRejectedSyncUseCase discardUseCase,
  }) : _watchUseCase = watchUseCase,
       _retryUseCase = retryUseCase,
       _discardUseCase = discardUseCase;

  final WatchRejectedSyncUseCase _watchUseCase;
  final RetryRejectedSyncUseCase _retryUseCase;
  final DiscardRejectedSyncUseCase _discardUseCase;

  /// Rejected records, oldest first. A record leaves the list once retried
  /// or discarded.
  Stream<List<RejectedSyncItem>> get items => _watchUseCase.execute();

  /// Ids of the local records the server rejected, so each list can mark
  /// them (H59). Every call opens a new stream: create it once per consumer.
  Stream<Set<String>> watchRejectedRecordIds() => _watchUseCase.execute().map(
    (items) => {
      for (final item in items)
        if (item.recordId != null) item.recordId!,
    },
  );

  /// Puts the record back in the queue and starts a sync cycle.
  Future<void> retry(String queueId) => _retryUseCase.execute(queueId);

  /// Deletes the local record with its items and photos.
  Future<void> discard(String queueId) => _discardUseCase.execute(queueId);
}

/// Spanish name of each record kind, as the operator knows it.
String rejectedSyncKindLabel(RejectedSyncKind kind) => switch (kind) {
  RejectedSyncKind.dailyReport => 'Parte diario',
  RejectedSyncKind.machineUsage => 'Uso de maquinaria',
  RejectedSyncKind.reception => 'Recepción',
  RejectedSyncKind.machineActivity => 'Actividad de maquinaria',
  RejectedSyncKind.receptionPhoto => 'Foto de recepción',
  RejectedSyncKind.dailyReportPhoto => 'Foto de parte diario',
  RejectedSyncKind.other => 'Otro registro',
};
