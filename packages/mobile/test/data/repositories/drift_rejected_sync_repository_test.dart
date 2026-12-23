import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/drift_rejected_sync_repository.dart';
import 'package:mobile/data/services/app_database.dart';
import 'package:mobile/data/services/catalog_seeder.dart';
import 'package:mobile/domain/models/rejected_sync_item.dart';

import 'drift_test_helper.dart';

void main() {
  late AppDatabase db;
  late DriftRejectedSyncRepository sut;

  setUp(() async {
    db = createTestDatabase();
    sut = DriftRejectedSyncRepository(db);
    await CatalogSeeder.seedIfEmpty(db);
  });

  tearDown(() => db.close());

  Future<String> enqueue(
    String entity,
    String entityId, {
    required DateTime createdAt,
    String? failedWith,
  }) async {
    final row = await db
        .into(db.syncQueue)
        .insertReturning(
          SyncQueueCompanion.insert(
            entity: entity,
            entityId: entityId,
            operation: 'CREATE',
            createdAt: Value(createdAt),
          ),
        );
    if (failedWith != null) {
      await db.syncQueueDao.markFailed(row.id, failedWith);
    }
    return row.id;
  }

  Future<void> addPhoto(String id, String entityType, String entityId) async {
    await db
        .into(db.photos)
        .insert(
          PhotosCompanion.insert(
            id: Value(id),
            entityType: entityType,
            entityId: entityId,
            localPath: '/app-docs/$id.jpg',
          ),
        );
    await enqueue('PHOTO', id, createdAt: DateTime.utc(2026, 12, 1, 9));
  }

  Future<void> addDailyReport(String id, {required DateTime date}) async {
    final task = await (db.select(db.tasks)..limit(1)).getSingle();
    final company = await (db.select(db.companies)..limit(1)).getSingle();
    final input = await (db.select(db.inputs)..limit(1)).getSingle();
    await db
        .into(db.dailyReports)
        .insert(
          DailyReportsCompanion.insert(
            id: Value(id),
            operatorId: 'operator-1',
            companyId: company.id,
            taskId: task.id,
            lotId: task.lotId,
            laborTypeId: task.laborTypeId,
            date: date,
            hectares: 10,
            hours: 2,
            status: 'PENDING_APPROVAL',
          ),
        );
    await db
        .into(db.dailyReportItems)
        .insert(
          DailyReportItemsCompanion.insert(
            dailyReportId: id,
            inputId: input.id,
            quantity: 5,
            unit: 'L',
          ),
        );
  }

  Future<void> addReception(String id, {required DateTime date}) async {
    final client = await (db.select(db.clients)..limit(1)).getSingle();
    final input = await (db.select(db.inputs)..limit(1)).getSingle();
    await db
        .into(db.receptions)
        .insert(
          ReceptionsCompanion.insert(
            id: Value(id),
            clientId: client.id,
            date: date,
            status: 'PENDING_VALIDATION',
          ),
        );
    await db
        .into(db.receptionItems)
        .insert(
          ReceptionItemsCompanion.insert(
            receptionId: id,
            inputId: input.id,
            quantity: 100,
            unit: 'L',
          ),
        );
  }

  Future<void> addMachineUsage(String id, {required DateTime workDate}) async {
    final task = await (db.select(db.tasks)..limit(1)).getSingle();
    final machine = await (db.select(db.machines)..limit(1)).getSingle();
    await db
        .into(db.machineUsages)
        .insert(
          MachineUsagesCompanion.insert(
            id: Value(id),
            machineId: machine.id,
            taskId: task.id,
            operatorId: 'operator-1',
            workDate: workDate,
            usageHours: const Value(3),
          ),
        );
  }

  Future<void> addMachineActivity(String id, {required DateTime date}) async {
    final machine = await (db.select(db.machines)..limit(1)).getSingle();
    await db
        .into(db.machineActivities)
        .insert(
          MachineActivitiesCompanion.insert(
            id: Value(id),
            machineId: machine.id,
            type: 'FUEL',
            date: date,
            liters: const Value(40),
          ),
        );
  }

  Future<SyncQueueEntry?> queueRow(String id) => (db.select(
    db.syncQueue,
  )..where((t) => t.id.equals(id))).getSingleOrNull();

  test(
    'watchRejected lists only FAILED rows with kind, record date and server message',
    () async {
      await addDailyReport('report-1', date: DateTime.utc(2026, 12, 2));
      await addMachineUsage('usage-1', workDate: DateTime.utc(2026, 12, 3));
      await addReception('reception-1', date: DateTime.utc(2026, 12, 4));
      await addMachineActivity('activity-1', date: DateTime.utc(2026, 12, 5));
      await addDailyReport('report-ok', date: DateTime.utc(2026, 12, 6));
      final reportQueueId = await enqueue(
        'DAILY_REPORT',
        'report-1',
        createdAt: DateTime.utc(2026, 12, 2, 10),
        failedWith: 'Lote inválido',
      );
      final usageQueueId = await enqueue(
        'MACHINE_USAGE',
        'usage-1',
        createdAt: DateTime.utc(2026, 12, 3, 10),
        failedWith: 'La máquina está en mantenimiento o inactiva',
      );
      final receptionQueueId = await enqueue(
        'RECEPTION',
        'reception-1',
        createdAt: DateTime.utc(2026, 12, 4, 10),
        failedWith: 'Cliente ajeno',
      );
      final activityQueueId = await enqueue(
        'MACHINE_ACTIVITY',
        'activity-1',
        createdAt: DateTime.utc(2026, 12, 5, 10),
        failedWith: 'Sin máquina',
      );
      await enqueue(
        'DAILY_REPORT',
        'report-ok',
        createdAt: DateTime.utc(2026, 12, 6, 10),
      );

      final items = await sut.watchRejected().first;

      expect(items.map((i) => i.queueId), [
        reportQueueId,
        usageQueueId,
        receptionQueueId,
        activityQueueId,
      ]);
      expect(items.map((i) => i.kind), [
        RejectedSyncKind.dailyReport,
        RejectedSyncKind.machineUsage,
        RejectedSyncKind.reception,
        RejectedSyncKind.machineActivity,
      ]);
      // Drift reads dates back in local time.
      expect(items.map((i) => i.date?.toUtc()), [
        DateTime.utc(2026, 12, 2),
        DateTime.utc(2026, 12, 3),
        DateTime.utc(2026, 12, 4),
        DateTime.utc(2026, 12, 5),
      ]);
      expect(items.map((i) => i.message), [
        'Lote inválido',
        'La máquina está en mantenimiento o inactiva',
        'Cliente ajeno',
        'Sin máquina',
      ]);
    },
  );

  test(
    'H59: watchRejected names each record: its id and what it is',
    () async {
      await addDailyReport('report-1', date: DateTime.utc(2026, 12, 2));
      await addMachineUsage('usage-1', workDate: DateTime.utc(2026, 12, 3));
      await addReception('reception-1', date: DateTime.utc(2026, 12, 4));
      await addMachineActivity('activity-1', date: DateTime.utc(2026, 12, 5));
      for (final (entity, id) in [
        ('DAILY_REPORT', 'report-1'),
        ('MACHINE_USAGE', 'usage-1'),
        ('RECEPTION', 'reception-1'),
        ('MACHINE_ACTIVITY', 'activity-1'),
      ]) {
        await enqueue(
          entity,
          id,
          createdAt: DateTime.utc(2026, 12, 1),
          failedWith: 'Rechazado',
        );
      }
      final task = await (db.select(db.tasks)..limit(1)).getSingle();
      final lot = await (db.select(
        db.lots,
      )..where((t) => t.id.equals(task.lotId))).getSingle();
      final labor = await (db.select(
        db.laborTypes,
      )..where((t) => t.id.equals(task.laborTypeId))).getSingle();
      final machine = await (db.select(db.machines)..limit(1)).getSingle();
      final client = await (db.select(db.clients)..limit(1)).getSingle();

      final items = await sut.watchRejected().first;
      final byRecord = {for (final i in items) i.recordId: i.detail};

      expect(byRecord, {
        'report-1': '${labor.name} · ${lot.name}',
        'usage-1': '${machine.name} · ${labor.name} · ${lot.name}',
        'reception-1': client.name,
        'activity-1': machine.name,
      });
    },
  );

  test('H59: a record that no longer exists has no detail', () async {
    await enqueue(
      'MACHINE_USAGE',
      'gone',
      createdAt: DateTime.utc(2026, 12, 1),
      failedWith: 'Rechazado',
    );

    final item = (await sut.watchRejected().first).single;

    expect(item.recordId, 'gone');
    expect(item.detail, isNull);
    expect(item.date, isNull);
  });

  /// Marks the queue row of photo [photoId] FAILED; returns its queue id.
  Future<String> failPhoto(String photoId, String message) async {
    final row = await (db.select(
      db.syncQueue,
    )..where((t) => t.entityId.equals(photoId))).getSingle();
    await db.syncQueueDao.markFailed(row.id, message);
    return row.id;
  }

  test(
    'S8.6: a rejected photo is listed as the photo of a reception or a daily '
    'report, with the date and detail of that record',
    () async {
      await addReception('reception-1', date: DateTime.utc(2026, 12, 4));
      await addDailyReport('report-1', date: DateTime.utc(2026, 12, 2));
      await addPhoto('photo-r', 'RECEPTION', 'reception-1');
      await addPhoto('photo-d', 'DAILY_REPORT', 'report-1');
      await failPhoto('photo-r', 'Álbum completo');
      await failPhoto('photo-d', 'Parte no encontrado');
      final client = await (db.select(db.clients)..limit(1)).getSingle();

      final items = await sut.watchRejected().first;
      final byRecord = {for (final i in items) i.recordId: i};

      expect(byRecord['photo-r']!.kind, RejectedSyncKind.receptionPhoto);
      expect(byRecord['photo-r']!.message, 'Álbum completo');
      expect(byRecord['photo-r']!.date?.toUtc(), DateTime.utc(2026, 12, 4));
      expect(byRecord['photo-r']!.detail, client.name);
      expect(byRecord['photo-d']!.kind, RejectedSyncKind.dailyReportPhoto);
      expect(byRecord['photo-d']!.message, 'Parte no encontrado');
      expect(byRecord['photo-d']!.date?.toUtc(), DateTime.utc(2026, 12, 2));
    },
  );

  test(
    'S8.6: discard of a rejected photo deletes the photo and its queue rows '
    'and returns its file; the record and its other photos stay',
    () async {
      await addReception('reception-1', date: DateTime.utc(2026, 12, 4));
      await addPhoto('photo-1', 'RECEPTION', 'reception-1');
      await addPhoto('photo-2', 'RECEPTION', 'reception-1');
      final id = await failPhoto('photo-1', 'Álbum completo');

      final paths = await sut.discard(id);

      expect(paths, ['/app-docs/photo-1.jpg']);
      expect(await db.select(db.photos).map((r) => r.id).get(), ['photo-2']);
      expect(await db.select(db.receptions).map((r) => r.id).get(), [
        'reception-1',
      ]);
      expect(await db.select(db.receptionItems).get(), hasLength(1));
      expect(await db.select(db.syncQueue).map((r) => r.entityId).get(), [
        'photo-2',
      ]);
      expect(await sut.watchRejected().first, isEmpty);
    },
  );

  test('S8.6: retry puts a rejected photo back in the queue', () async {
    await addReception('reception-1', date: DateTime.utc(2026, 12, 4));
    await addPhoto('photo-1', 'RECEPTION', 'reception-1');
    final id = await failPhoto('photo-1', 'Error del servidor');

    await sut.retry(id);

    final row = await queueRow(id);
    expect(row!.status, 'PENDING');
    expect(row.attempts, 0);
    expect(await sut.watchRejected().first, isEmpty);
  });

  test('retry of a rejected record also puts back its rejected photos, and '
      'only those', () async {
    await addReception('reception-1', date: DateTime.utc(2026, 12, 4));
    await addReception('reception-2', date: DateTime.utc(2026, 12, 4));
    await addDailyReport('report-1', date: DateTime.utc(2026, 12, 2));
    await addPhoto('photo-1', 'RECEPTION', 'reception-1');
    await addPhoto('photo-2', 'RECEPTION', 'reception-1');
    await addPhoto('photo-3', 'RECEPTION', 'reception-2');
    await addPhoto('photo-4', 'DAILY_REPORT', 'report-1');
    final parentId = await enqueue(
      'RECEPTION',
      'reception-1',
      createdAt: DateTime.utc(2026, 12, 4),
      failedWith: 'Rechazado',
    );
    final failed1 = await failPhoto('photo-1', 'Esperando');
    final failed3 = await failPhoto('photo-3', 'Esperando');
    final failed4 = await failPhoto('photo-4', 'Esperando');

    await sut.retry(parentId);

    expect((await queueRow(parentId))!.status, 'PENDING');
    final photo1 = (await queueRow(failed1))!;
    expect(photo1.status, 'PENDING');
    expect(photo1.attempts, 0);
    expect(photo1.lastError, isNull);
    // photo-2 was still PENDING; other records' photos stay rejected.
    expect((await queueRow(failed3))!.status, 'FAILED');
    expect((await queueRow(failed4))!.status, 'FAILED');
  });

  test('retry of a rejected daily report also puts back its rejected photos',
      () async {
    await addDailyReport('report-1', date: DateTime.utc(2026, 12, 2));
    await addPhoto('photo-1', 'DAILY_REPORT', 'report-1');
    final parentId = await enqueue(
      'DAILY_REPORT',
      'report-1',
      createdAt: DateTime.utc(2026, 12, 2),
      failedWith: 'Rechazado',
    );
    final failed = await failPhoto('photo-1', 'Esperando');

    await sut.retry(parentId);

    expect((await queueRow(failed))!.status, 'PENDING');
  });

  test('watchRejectedCount counts FAILED rows only', () async {
    await addMachineUsage('usage-1', workDate: DateTime.utc(2026, 12, 3));
    await enqueue(
      'MACHINE_USAGE',
      'usage-1',
      createdAt: DateTime.utc(2026, 12, 3),
      failedWith: 'Rechazado',
    );
    await enqueue(
      'DAILY_REPORT',
      'report-x',
      createdAt: DateTime.utc(2026, 12, 3),
    );

    expect(await sut.watchRejectedCount().first, 1);
  });

  test(
    'retry puts the row back to PENDING with attempts reset and the error cleared',
    () async {
      await addMachineUsage('usage-1', workDate: DateTime.utc(2026, 12, 3));
      final id = await enqueue(
        'MACHINE_USAGE',
        'usage-1',
        createdAt: DateTime.utc(2026, 12, 3),
        failedWith: 'Rechazado',
      );

      await sut.retry(id);

      final row = await queueRow(id);
      expect(row!.status, 'PENDING');
      expect(row.attempts, 0);
      expect(row.lastError, isNull);
      expect(await sut.watchRejected().first, isEmpty);
    },
  );

  test(
    'discard of a daily report deletes the report, its items, its photos and their queue rows, and its own queue row',
    () async {
      await addDailyReport('report-1', date: DateTime.utc(2026, 12, 2));
      await addPhoto('photo-1', 'DAILY_REPORT', 'report-1');
      await addPhoto('photo-2', 'DAILY_REPORT', 'report-1');
      final id = await enqueue(
        'DAILY_REPORT',
        'report-1',
        createdAt: DateTime.utc(2026, 12, 2),
        failedWith: 'Lote inválido',
      );
      // Another record that must survive the discard.
      await addDailyReport('report-2', date: DateTime.utc(2026, 12, 3));
      await addPhoto('photo-3', 'DAILY_REPORT', 'report-2');
      final otherId = await enqueue(
        'DAILY_REPORT',
        'report-2',
        createdAt: DateTime.utc(2026, 12, 3),
      );

      final paths = await sut.discard(id);

      expect(
        paths,
        unorderedEquals(['/app-docs/photo-1.jpg', '/app-docs/photo-2.jpg']),
      );
      expect(await db.select(db.dailyReports).map((r) => r.id).get(), [
        'report-2',
      ]);
      expect(
        await db.select(db.dailyReportItems).map((r) => r.dailyReportId).get(),
        ['report-2'],
      );
      expect(await db.select(db.photos).map((r) => r.id).get(), ['photo-3']);
      final queue = await db.select(db.syncQueue).get();
      expect(
        queue.map((r) => r.entityId),
        unorderedEquals(['photo-3', 'report-2']),
      );
      expect(await queueRow(otherId), isNotNull);
      expect(await sut.watchRejected().first, isEmpty);
    },
  );

  test(
    'discard of a reception deletes the reception, its items, its photos and their queue rows',
    () async {
      await addReception('reception-1', date: DateTime.utc(2026, 12, 4));
      await addPhoto('photo-1', 'RECEPTION', 'reception-1');
      final id = await enqueue(
        'RECEPTION',
        'reception-1',
        createdAt: DateTime.utc(2026, 12, 4),
        failedWith: 'Cliente ajeno',
      );

      final paths = await sut.discard(id);

      expect(paths, ['/app-docs/photo-1.jpg']);
      expect(await db.select(db.receptions).get(), isEmpty);
      expect(await db.select(db.receptionItems).get(), isEmpty);
      expect(await db.select(db.photos).get(), isEmpty);
      expect(await db.select(db.syncQueue).get(), isEmpty);
    },
  );

  test(
    'discard of a machine usage and a machine activity deletes each record and its queue row',
    () async {
      await addMachineUsage('usage-1', workDate: DateTime.utc(2026, 12, 3));
      await addMachineActivity('activity-1', date: DateTime.utc(2026, 12, 5));
      final usageQueueId = await enqueue(
        'MACHINE_USAGE',
        'usage-1',
        createdAt: DateTime.utc(2026, 12, 3),
        failedWith: 'Rechazado',
      );
      final activityQueueId = await enqueue(
        'MACHINE_ACTIVITY',
        'activity-1',
        createdAt: DateTime.utc(2026, 12, 5),
        failedWith: 'Rechazado',
      );

      expect(await sut.discard(usageQueueId), isEmpty);
      expect(await sut.discard(activityQueueId), isEmpty);

      expect(await db.select(db.machineUsages).get(), isEmpty);
      expect(await db.select(db.machineActivities).get(), isEmpty);
      expect(await db.select(db.syncQueue).get(), isEmpty);
    },
  );

  test('retry and discard leave a row that is not FAILED untouched', () async {
    await addMachineUsage('usage-1', workDate: DateTime.utc(2026, 12, 3));
    final id = await enqueue(
      'MACHINE_USAGE',
      'usage-1',
      createdAt: DateTime.utc(2026, 12, 3),
    );
    await db.syncQueueDao.requeue(id, 'sin red');

    await sut.retry(id);
    expect(await sut.discard(id), isEmpty);

    final row = await queueRow(id);
    expect(row!.status, 'PENDING');
    expect(row.attempts, 1);
    expect(row.lastError, 'sin red');
    expect(await db.select(db.machineUsages).get(), hasLength(1));
  });
}
