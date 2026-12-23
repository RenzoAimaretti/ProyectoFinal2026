import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/drift_sync_queue_repository.dart';
import 'package:mobile/data/services/app_database.dart';
import 'package:mobile/domain/models/enums.dart';

import 'drift_test_helper.dart';

/// 6.3 — adaptador drift del outbox: lifecycle, FIFO y recover.
void main() {
  late AppDatabase db;
  late DriftSyncQueueRepository store;

  setUp(() {
    db = createTestDatabase();
    store = DriftSyncQueueRepository(db);
  });

  tearDown(() => db.close());

  Future<void> seed({
    required String id,
    required String entity,
    required String entityId,
    String operation = 'CREATE',
    int attempts = 0,
    String status = 'PENDING',
    String? lastError,
    DateTime? createdAt,
  }) async {
    await db.into(db.syncQueue).insert(
          SyncQueueCompanion.insert(
            id: Value(id),
            entity: entity,
            entityId: entityId,
            operation: operation,
            status: Value(status),
            attempts: Value(attempts),
            lastError: Value.absentIfNull(lastError),
            createdAt: Value.absentIfNull(createdAt),
          ),
        );
  }

  test('nextPendingBatch: FIFO por createdAt asc y solo PENDING', () async {
    await seed(
        id: 'a', entity: 'DAILY_REPORT', entityId: 'r1',
        createdAt: DateTime(2026, 1, 1));
    await seed(
        id: 'b', entity: 'RECEPTION', entityId: 'r2',
        createdAt: DateTime(2026, 1, 2));
    await seed(
        id: 'c', entity: 'DAILY_REPORT', entityId: 'r3',
        status: 'FAILED', createdAt: DateTime(2025, 12, 31));

    final batch = await store.nextPendingBatch(limit: 10);

    expect(batch.map((i) => i.id), ['a', 'b']);
    expect(batch.first.operation, SyncOperation.create);
    expect(batch.first.entityId, 'r1');
  });

  test('nextPendingBatch with entities returns only those entities (H33)',
      () async {
    for (var n = 0; n < 3; n++) {
      await seed(
          id: 'photo$n', entity: 'PHOTO', entityId: 'p$n',
          createdAt: DateTime(2026, 1, 1, 0, n));
    }
    await seed(
        id: 'report', entity: 'DAILY_REPORT', entityId: 'r1',
        createdAt: DateTime(2026, 1, 2));

    final batch = await store.nextPendingBatch(
      limit: 2,
      entities: {'DAILY_REPORT', 'MACHINE_USAGE'},
    );

    expect(batch.map((i) => i.id), ['report']);
  });

  test('nextPendingBatch with operations returns only those operations of '
      'the listed entities', () async {
    await seed(
        id: 'photo-del', entity: 'PHOTO', entityId: 'p0',
        operation: 'DELETE', createdAt: DateTime(2026, 1, 1));
    await seed(
        id: 'photo-new', entity: 'PHOTO', entityId: 'p1',
        createdAt: DateTime(2026, 1, 2));
    await seed(
        id: 'report', entity: 'DAILY_REPORT', entityId: 'r1',
        createdAt: DateTime(2026, 1, 3));

    final batch = await store.nextPendingBatch(
      limit: 10,
      entities: {'PHOTO', 'DAILY_REPORT'},
      operations: {
        'PHOTO': {SyncOperation.create},
      },
    );

    expect(batch.map((i) => i.id), ['photo-new', 'report']);
  });

  test('T55 verifier P1: rows with the same createdAt keep insertion order, '
      'other entities are neither skipped nor reordered, and PHOTO/DELETE '
      'is excluded', () async {
    final at = DateTime(2026, 6, 15, 10);
    final rows = [
      ('a', 'DAILY_REPORT', 'CREATE'),
      ('b', 'PHOTO', 'DELETE'),
      ('c', 'RECEPTION', 'CREATE'),
      ('d', 'PHOTO', 'CREATE'),
      ('e', 'MACHINE_USAGE', 'CREATE'),
      ('f', 'PHOTO', 'CREATE'),
      ('g', 'MACHINE_ACTIVITY', 'UPDATE'),
    ];
    // Queue ids in reverse order, so the result cannot come from id order.
    for (var i = 0; i < rows.length; i++) {
      final (entityId, entity, operation) = rows[i];
      await seed(
          id: 'id-${rows.length - i}', entity: entity, entityId: entityId,
          operation: operation, createdAt: at);
    }

    final batch = await store.nextPendingBatch(
      limit: 10,
      entities: {
        'DAILY_REPORT',
        'RECEPTION',
        'PHOTO',
        'MACHINE_USAGE',
        'MACHINE_ACTIVITY',
      },
      operations: {
        'PHOTO': {SyncOperation.create},
      },
    );

    expect(batch.map((i) => i.entityId), ['a', 'c', 'd', 'e', 'f', 'g']);
  });

  test('markDone borra la fila', () async {
    await seed(id: 'a', entity: 'DAILY_REPORT', entityId: 'r1');

    await store.markProcessing('a');
    await store.markDone('a');

    final remaining = await db.select(db.syncQueue).get();
    expect(remaining, isEmpty);
  });

  test('requeue: PENDING + attempts+1 + lastError', () async {
    await seed(id: 'a', entity: 'DAILY_REPORT', entityId: 'r1');

    await store.requeue('a', 'boom');

    final row = (await db.select(db.syncQueue).get()).single;
    expect(row.status, 'PENDING');
    expect(row.attempts, 1);
    expect(row.lastError, 'boom');
  });

  test('markFailed: FAILED + attempts+1 + lastError', () async {
    await seed(id: 'a', entity: 'DAILY_REPORT', entityId: 'r1', attempts: 3);

    await store.markFailed('a', 'task not found');

    final row = (await db.select(db.syncQueue).get()).single;
    expect(row.status, 'FAILED');
    expect(row.attempts, 4);
    expect(row.lastError, 'task not found');
  });

  test('recoverInterrupted: PROCESSING → PENDING', () async {
    await seed(id: 'a', entity: 'DAILY_REPORT', entityId: 'r1',
        status: 'PROCESSING');

    await store.recoverInterrupted();

    final row = (await db.select(db.syncQueue).get()).single;
    expect(row.status, 'PENDING');
  });
}
