import 'package:drift/drift.dart';

import '../app_database.dart';
import '../tables/infra_tables.dart';

part 'sync_queue_dao.g.dart';

@DriftAccessor(tables: [SyncQueue])
class SyncQueueDao extends DatabaseAccessor<AppDatabase>
    with _$SyncQueueDaoMixin {
  SyncQueueDao(super.db);


  /// Rows still waiting to be sent, `PENDING` or `PROCESSING` (badge
  /// "pendientes de sincronización" and the logout warning).
  Stream<int> watchPendingCount() => _countWithStatus(_unsent).watchSingle();

  /// Rows still waiting to be sent, `PENDING` or `PROCESSING`.
  Future<int> countPending() => _countWithStatus(_unsent).getSingle();

  /// Rows the server rejected for good (`FAILED`).
  Stream<int> watchFailedCount() => _countWithStatus({'FAILED'}).watchSingle();

  /// Rows the server rejected for good (`FAILED`).
  Future<int> countFailed() => _countWithStatus({'FAILED'}).getSingle();

  /// `FAILED` rows in FIFO order (`createdAt` ascending).
  Stream<List<SyncQueueEntry>> watchFailed() {
    return (select(syncQueue)
          ..where((t) => t.status.equals('FAILED'))
          ..orderBy([(t) => OrderingTerm.asc(t.createdAt)]))
        .watch();
  }

  /// Puts a `FAILED` row back in the queue: `PENDING`, attempts 0 and no
  /// error. Any other row is left untouched.
  Future<void> retryFailed(String id) {
    return (update(syncQueue)
          ..where((t) => t.id.equals(id) & t.status.equals('FAILED')))
        .write(
          SyncQueueCompanion(
            status: const Value('PENDING'),
            attempts: const Value(0),
            lastError: const Value(null),
            updatedAt: Value(DateTime.now()),
          ),
        );
  }

  static const _unsent = {'PENDING', 'PROCESSING'};

  /// Ids of the records waiting to be sent, `PENDING` or `PROCESSING`.
  Stream<Set<String>> watchWaitingIds() => _watchEntityIds(_unsent);

  /// Ids of the records waiting to be sent or rejected by the server.
  Stream<Set<String>> watchUnsentIds() =>
      _watchEntityIds({..._unsent, 'FAILED'});

  Stream<Set<String>> _watchEntityIds(Set<String> statuses) {
    return (selectOnly(syncQueue)
          ..addColumns([syncQueue.entityId])
          ..where(syncQueue.status.isIn(statuses)))
        .map((row) => row.read(syncQueue.entityId)!)
        .watch()
        .map((ids) => ids.toSet());
  }

  Selectable<int> _countWithStatus(Set<String> statuses) {
    final countExp = syncQueue.id.count();
    return (selectOnly(syncQueue)
          ..addColumns([countExp])
          ..where(syncQueue.status.isIn(statuses)))
        .map((row) => row.read(countExp) ?? 0);
  }

  /// Cantidad total de filas del outbox, en cualquier estado. Solo sube cuando
  /// se encola una fila nueva (dispara el sync al guardar).
  Stream<int> watchQueuedCount() {
    final countExp = syncQueue.id.count();
    return (selectOnly(syncQueue)..addColumns([countExp]))
        .map((row) => row.read(countExp) ?? 0)
        .watchSingle();
  }

  // ─── Motor de sincronización (Sprint 2) ─────────────────────────────────────

  /// Próximas filas `PENDING` en orden FIFO (`createdAt` ascendente).
  ///
  /// With [entities], only rows of those entities are returned.
  ///
  /// [operations] maps an entity to the operation names whose rows are
  /// returned; rows of entities not in it are not filtered by operation.
  Future<List<SyncQueueEntry>> nextPendingBatch({
    int limit = 10,
    Set<String>? entities,
    Map<String, Set<String>>? operations,
  }) {
    return (select(syncQueue)
          ..where((t) => t.status.equals('PENDING'))
          ..where((t) => entities == null
              ? const Constant(true)
              : t.entity.isIn(entities))
          ..where((t) {
            Expression<bool> allowed = const Constant(true);
            for (final MapEntry(key: entity, value: names)
                in (operations ?? const <String, Set<String>>{}).entries) {
              allowed = allowed &
                  (t.entity.equals(entity).not() | t.operation.isIn(names));
            }
            return allowed;
          })
          ..orderBy([(t) => OrderingTerm.asc(t.createdAt)])
          ..limit(limit))
        .get();
  }

  /// `PENDING → PROCESSING` antes de despachar al handler.
  Future<void> markProcessing(String id) {
    return (update(syncQueue)..where((t) => t.id.equals(id))).write(
          SyncQueueCompanion(
            status: const Value('PROCESSING'),
            updatedAt: Value(DateTime.now()),
          ),
        );
  }

  /// Éxito: transición `DONE` + borrado en una sola transacción (DONE es
  /// efímero, spec A2).
  Future<void> markDone(String id) {
    return transaction(() async {
      await (update(syncQueue)..where((t) => t.id.equals(id))).write(
            SyncQueueCompanion(
              status: const Value('DONE'),
              updatedAt: Value(DateTime.now()),
            ),
          );
      await (delete(syncQueue)..where((t) => t.id.equals(id))).go();
    });
  }

  /// Error retriable (5xx/red): `PENDING` + `attempts+1` + `lastError`.
  Future<void> requeue(String id, String lastError) {
    return transaction(() async {
      final row = await (select(syncQueue)..where((t) => t.id.equals(id)))
          .getSingleOrNull();
      if (row == null) return;
      await (update(syncQueue)..where((t) => t.id.equals(id))).write(
            SyncQueueCompanion(
              status: const Value('PENDING'),
              attempts: Value(row.attempts + 1),
              lastError: Value(lastError),
              updatedAt: Value(DateTime.now()),
            ),
          );
    });
  }

  /// Error permanente (4xx): conserva la fila con `attempts+1` y `lastError`.
  Future<void> markFailed(String id, String lastError) {
    return transaction(() async {
      final row = await (select(syncQueue)..where((t) => t.id.equals(id)))
          .getSingleOrNull();
      if (row == null) return;
      await (update(syncQueue)..where((t) => t.id.equals(id))).write(
            SyncQueueCompanion(
              status: const Value('FAILED'),
              attempts: Value(row.attempts + 1),
              lastError: Value(lastError),
              updatedAt: Value(DateTime.now()),
            ),
          );
    });
  }

  /// Restaura filas `PROCESSING` huérfanas (crash a mitad de push) a `PENDING`.
  Future<void> recoverInterrupted() {
    return (update(syncQueue)..where((t) => t.status.equals('PROCESSING')))
        .write(
          SyncQueueCompanion(
            status: const Value('PENDING'),
            updatedAt: Value(DateTime.now()),
          ),
        );
  }
}
