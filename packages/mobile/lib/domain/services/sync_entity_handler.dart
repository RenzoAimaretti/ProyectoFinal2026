import '../models/enums.dart';
import '../models/sync_queue_item.dart';

/// Handler concreto de una entidad de la cola de sincronización.
///
/// El motor de sincronización no conoce entidades: despacha por `entity`
/// (string) a este contrato. El handler lanza [SyncRetriableException]
/// (5xx/red) o [SyncPermanentException] (4xx) para que el engine decida la
/// transición de la fila.
abstract class SyncEntityHandler {
  Future<void> handle(SyncQueueItem item);
}

/// A handler that sends only some operations of its entity (for example the
/// `PHOTO` handler sends CREATE rows, S8.1). The engine reads only those rows
/// of the entity: rows of its other operations stay `PENDING`, untouched, and
/// do not block the queue.
abstract class OperationScopedSyncHandler implements SyncEntityHandler {
  Set<SyncOperation> get operations;
}
