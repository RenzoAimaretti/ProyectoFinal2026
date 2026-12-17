import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/services/app_database.dart';

import '../../repositories/drift_test_helper.dart';

void main() {
  late AppDatabase db;

  setUp(() => db = createTestDatabase());
  tearDown(() => db.close());

  Future<String> enqueue(String entityId) async {
    final row = await db.into(db.syncQueue).insertReturning(
          SyncQueueCompanion.insert(
            entity: 'DAILY_REPORT',
            entityId: entityId,
            operation: 'CREATE',
          ),
        );
    return row.id;
  }

  test('watchQueuedCount cuenta todas las filas del outbox, sin importar el estado',
      () async {
    expect(await db.syncQueueDao.watchQueuedCount().first, 0);

    final first = await enqueue('report-1');
    final second = await enqueue('report-2');
    await enqueue('report-3');
    await db.syncQueueDao.markProcessing(first);
    await db.syncQueueDao.markFailed(second, 'rechazado');

    expect(await db.syncQueueDao.watchQueuedCount().first, 3);
  });

  test('un reintento no cambia el total; un envío exitoso lo baja', () async {
    final id = await enqueue('report-1');

    await db.syncQueueDao.markProcessing(id);
    await db.syncQueueDao.requeue(id, 'sin red');
    expect(await db.syncQueueDao.watchQueuedCount().first, 1);

    await db.syncQueueDao.markDone(id);
    expect(await db.syncQueueDao.watchQueuedCount().first, 0);
  });

  test('watchPendingCount counts PENDING and PROCESSING rows, not FAILED ones',
      () async {
    final first = await enqueue('report-1');
    final second = await enqueue('report-2');
    await enqueue('report-3');
    await db.syncQueueDao.markProcessing(first);
    await db.syncQueueDao.markFailed(second, 'rechazado');

    expect(await db.syncQueueDao.watchPendingCount().first, 2);
  });

  group('nextPendingBatch FIFO within the same second (H56)', () {
    // created_at is stored with second resolution: a report and its photos
    // saved in the same second tie on it. The tie still resolves in insertion
    // order: the query reads idx_sync_queue_status_created, whose entries
    // with equal keys are ordered by rowid.
    final sameSecond = DateTime(2026, 1, 1, 12, 0, 0);

    Future<void> enqueueAt(String id, String entity) {
      return db.into(db.syncQueue).insert(
            SyncQueueCompanion.insert(
              id: Value(id),
              entity: entity,
              entityId: 'e-$id',
              operation: 'CREATE',
              createdAt: Value(sameSecond),
            ),
          );
    }

    test('rows created in the same second come out in insertion order',
        () async {
      // Ids sort opposite to insertion order, so an id tie-break would fail.
      await enqueueAt('z-report', 'DAILY_REPORT');
      await enqueueAt('y-photo-1', 'PHOTO');
      await enqueueAt('x-photo-2', 'PHOTO');

      final batch = await db.syncQueueDao.nextPendingBatch();

      expect(batch.map((r) => r.id), ['z-report', 'y-photo-1', 'x-photo-2']);
    });

    test('insertion order holds with an entity filter and after a row is '
        'requeued', () async {
      await enqueueAt('z-report', 'DAILY_REPORT');
      await enqueueAt('y-photo', 'PHOTO');
      await enqueueAt('x-usage', 'MACHINE_USAGE');
      await db.syncQueueDao.markProcessing('z-report');
      await db.syncQueueDao.requeue('z-report', 'sin red');

      final batch = await db.syncQueueDao.nextPendingBatch(
        entities: {'DAILY_REPORT', 'MACHINE_USAGE'},
      );

      expect(batch.map((r) => r.id), ['z-report', 'x-usage']);
    });
  });
}
