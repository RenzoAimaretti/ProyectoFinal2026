import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/drift_daily_report_repository.dart';
import 'package:mobile/data/repositories/drift_local_data_repository.dart';
import 'package:mobile/data/repositories/drift_photo_repository.dart';
import 'package:mobile/data/repositories/drift_rejected_sync_repository.dart';
import 'package:mobile/data/repositories/drift_sync_queue_repository.dart';
import 'package:mobile/data/services/app_database.dart'
    hide DailyReport, DailyReportItem, Photo;
import 'package:mobile/data/services/catalog_seeder.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/daily_report.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/photo.dart';
import 'package:mobile/domain/models/sync_queue_item.dart';
import 'package:mobile/domain/repositories/photo_storage_repository.dart';
import 'package:mobile/domain/services/sync_delayer.dart';
import 'package:mobile/domain/services/sync_engine.dart';
import 'package:mobile/domain/services/sync_entity_handler.dart';
import 'package:mobile/domain/usecases/discard_rejected_sync_usecase.dart';
import 'package:mobile/domain/usecases/retry_rejected_sync_usecase.dart';

import 'drift_test_helper.dart';

class _NoDelay implements SyncDelayer {
  @override
  Future<void> delay(Duration duration) async {}
}

/// Handler scripted per call: each call pops the next behavior.
class _Scripted implements SyncEntityHandler {
  _Scripted(this.script);
  final List<Future<void> Function(SyncQueueItem)> script;
  final handled = <String>[];
  @override
  Future<void> handle(SyncQueueItem item) async {
    handled.add(item.entityId);
    final next = script.isEmpty
        ? (SyncQueueItem _) async {}
        : script.removeAt(0);
    await next(item);
  }
}

class _ThrowingStorage implements PhotoStorageRepository {
  final deleted = <String>[];
  @override
  Future<String> copyToAppDocs(String sourcePath) async => sourcePath;
  @override
  Future<void> deleteFile(String storedPath) async {
    deleted.add(storedPath);
    throw StateError('disk');
  }
}

void main() {
  late AppDatabase db;
  late DriftRejectedSyncRepository repo;

  setUp(() async {
    db = createTestDatabase();
    repo = DriftRejectedSyncRepository(db);
    await CatalogSeeder.seedIfEmpty(db);
  });
  tearDown(() => db.close());

  Future<String> createReport(String id) async {
    final task = await (db.select(db.tasks)..limit(1)).getSingle();
    final company = await (db.select(db.companies)..limit(1)).getSingle();
    final inputs = await (db.select(db.inputs)..limit(2)).get();
    return DriftDailyReportRepository(db).create(
      DailyReport(
        id: id,
        operatorId: 'u1',
        companyId: company.id,
        taskId: task.id,
        lotId: task.lotId,
        laborTypeId: task.laborTypeId,
        date: DateTime(2026, 12, 1),
        hectares: 1,
        hours: 1,
        status: DailyReportStatus.pendingApproval,
      ),
      [
        for (final i in inputs)
          DailyReportItem(inputId: i.id, quantity: 1, unit: 'L'),
      ],
    );
  }

  Future<String> queueIdOf(String entityId) async => (await (db.select(
    db.syncQueue,
  )..where((t) => t.entityId.equals(entityId))).getSingle()).id;

  test('S7.4 discard through the real creators, foreign keys ON', () async {
    final fk = await db.customSelect('PRAGMA foreign_keys').getSingle();
    expect(fk.data.values.first, 1);

    await createReport('r1');
    await createReport('r2');
    final photos = DriftPhotoRepository(db);
    await photos.add(
      const Photo(
        id: 'p1',
        entityType: PhotoEntityType.dailyReport,
        entityId: 'r1',
        localPath: '/d/p1.jpg',
      ),
    );
    await photos.add(
      const Photo(
        id: 'p2',
        entityType: PhotoEntityType.dailyReport,
        entityId: 'r2',
        localPath: '/d/p2.jpg',
      ),
    );
    // A reception photo whose entityId collides with r1 must survive.
    await photos.add(
      const Photo(
        id: 'p3',
        entityType: PhotoEntityType.reception,
        entityId: 'r1',
        localPath: '/d/p3.jpg',
      ),
    );
    final q1 = await queueIdOf('r1');
    await db.syncQueueDao.markFailed(q1, 'rechazado');

    final storage = _ThrowingStorage();
    await DiscardRejectedSyncUseCase(repo, storage).execute(q1);

    expect(storage.deleted, ['/d/p1.jpg']);
    expect(await db.select(db.dailyReports).map((r) => r.id).get(), ['r2']);
    expect(
      (await db.select(db.dailyReportItems).map((r) => r.dailyReportId).get())
          .toSet(),
      {'r2'},
    );
    expect(
      await db.select(db.photos).map((r) => r.id).get(),
      unorderedEquals(['p2', 'p3']),
    );
    expect(
      await db.select(db.syncQueue).map((r) => r.entityId).get(),
      unorderedEquals(['r2', 'p2', 'p3']),
    );
    expect(await repo.watchRejectedCount().first, 0);
  });

  test('S7.3/S7.4 a PROCESSING row passed by id is untouched', () async {
    await createReport('r1');
    final q1 = await queueIdOf('r1');
    await db.syncQueueDao.markProcessing(q1);
    await repo.retry(q1);
    expect(await repo.discard(q1), isEmpty);
    final row = await (db.select(
      db.syncQueue,
    )..where((t) => t.id.equals(q1))).getSingle();
    expect(row.status, 'PROCESSING');
    expect(await db.select(db.dailyReports).get(), hasLength(1));
    expect(await DriftLocalDataRepository(db).countPendingSync(), 1);
  });

  test('S7.3 retry runs a cycle that sends the row (real engine)', () async {
    await createReport('r1');
    final handler = _Scripted([
      (_) async => throw const SyncPermanentException('Lote inválido'),
    ]);
    final engine = SyncEngine(
      queue: DriftSyncQueueRepository(db),
      handlers: {'DAILY_REPORT': handler},
      delayer: _NoDelay(),
    );
    await engine.runCycle();
    final q1 = await queueIdOf('r1');
    expect(await repo.watchRejectedCount().first, 1);

    await RetryRejectedSyncUseCase(repo, runSync: engine.runCycle).execute(q1);
    await pumpEventQueue(times: 50);

    expect(handler.handled, ['r1', 'r1']);
    expect(await db.select(db.syncQueue).get(), isEmpty);
  });

  test(
    'S7.3 retry while a cycle is running: the same cycle picks it up',
    () async {
      await createReport('r1');
      await createReport('r2');
      final q1 = await queueIdOf('r1');
      await db.syncQueueDao.markFailed(q1, 'rechazado');
      final gate = Completer<void>();
      final entered = Completer<void>();
      final handler = _Scripted([
        (_) async {
          entered.complete();
          await gate.future;
        },
      ]);
      final engine = SyncEngine(
        queue: DriftSyncQueueRepository(db),
        handlers: {'DAILY_REPORT': handler},
        delayer: _NoDelay(),
      );
      final cycle = engine.runCycle();
      await entered.future; // r2 in flight
      await RetryRejectedSyncUseCase(
        repo,
        runSync: engine.runCycle,
      ).execute(q1);
      gate.complete();
      await cycle;

      expect(handler.handled, ['r2', 'r1']);
      expect(await db.select(db.syncQueue).get(), isEmpty);
    },
  );

  test(
    'C2: retried row without a session stays PENDING, syncs after login',
    () async {
      await createReport('r1');
      final q1 = await queueIdOf('r1');
      await db.syncQueueDao.markFailed(q1, 'Sesión expirada');
      final handler = _Scripted([
        (_) async => throw SyncSessionUnavailableException('sin sesión'),
      ]);
      final engine = SyncEngine(
        queue: DriftSyncQueueRepository(db),
        handlers: {'DAILY_REPORT': handler},
        delayer: _NoDelay(),
      );
      await RetryRejectedSyncUseCase(
        repo,
        runSync: engine.runCycle,
      ).execute(q1);
      await pumpEventQueue(times: 50);
      final row = await (db.select(
        db.syncQueue,
      )..where((t) => t.id.equals(q1))).getSingle();
      expect(row.status, 'PENDING');
      expect(await repo.watchRejectedCount().first, 0);
      expect(await db.syncQueueDao.watchPendingCount().first, 1);

      await engine.runCycle(); // after re-login
      expect(await db.select(db.syncQueue).get(), isEmpty);
    },
  );
}
