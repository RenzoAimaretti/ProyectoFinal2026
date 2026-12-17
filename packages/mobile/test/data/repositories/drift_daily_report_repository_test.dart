import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/drift_daily_report_repository.dart';
import 'package:mobile/data/services/app_database.dart' hide DailyReport, DailyReportItem;
import 'package:mobile/domain/models/daily_report.dart';
import 'package:mobile/domain/models/enums.dart';

import 'drift_test_helper.dart';

void main() {
  late AppDatabase db;
  late DriftDailyReportRepository sut;

  setUp(() async {
    db = createTestDatabase();
    sut = DriftDailyReportRepository(db);

    // Insertar FKs requeridas por DailyReports (incluida la tarea R007).
    await db.into(db.companies).insert(CompaniesCompanion.insert(
          id: Value('company-1'),
          name: 'Firma Test',
          cuit: '30-12345678-9',
        ));
    await db.into(db.clients).insert(ClientsCompanion.insert(
          id: Value('client-1'),
          name: 'Cliente Test',
        ));
    await db.into(db.farms).insert(FarmsCompanion.insert(
          id: Value('farm-1'),
          clientId: 'client-1',
          name: 'Campo Test',
          surface: 500.0,
        ));
    await db.into(db.lots).insert(LotsCompanion.insert(
          id: Value('lot-1'),
          farmId: 'farm-1',
          name: 'Lote 1',
          area: 100.0,
        ));
    await db.into(db.laborTypes).insert(LaborTypesCompanion.insert(
          id: Value('labor-1'),
          name: 'Siembra',
        ));
    await db.into(db.inputs).insert(InputsCompanion.insert(
          id: Value('input-1'),
          name: 'Glifosato',
          unit: 'L',
        ));
    await db.into(db.tasks).insert(TasksCompanion.insert(
          id: Value('task-1'),
          lotId: 'lot-1',
          laborTypeId: 'labor-1',
          status: 'PENDING',
        ));
  });

  tearDown(() => db.close());

  DailyReport newReport() => DailyReport(
        operatorId: 'op-1',
        companyId: 'company-1',
        taskId: 'task-1',
        lotId: 'lot-1',
        laborTypeId: 'labor-1',
        date: DateTime(2026, 6, 15),
        hectares: 10.0,
        hours: 8.0,
        status: DailyReportStatus.PENDING_APPROVAL,
      );

  test('create cabecera + items en transacción devuelve id', () async {
    final items = [
      const DailyReportItem(inputId: 'input-1', quantity: 5, unit: 'L'),
    ];

    final id = await sut.create(newReport(), items);

    expect(id, isNotEmpty);
  });

  test('create persiste taskId en la fila (R007)', () async {
    await sut.create(newReport(), []);

    final result = await sut.watchByFilter().first;
    expect(result, hasLength(1));
    expect(result.first.taskId, 'task-1');
  });

  test('watchByFilter refleja los partes creados', () async {
    await sut.create(newReport(), []);

    final result = await sut.watchByFilter().first;
    expect(result, hasLength(1));
    expect(result.first.status, DailyReportStatus.PENDING_APPROVAL);
  });

  test('watchSummaries resuelve lotName/laborName por join', () async {
    await sut.create(newReport(), []);

    final result = await sut.watchSummaries().first;
    expect(result, hasLength(1));
    expect(result.first.lotName, 'Lote 1');
    expect(result.first.laborName, 'Siembra');
  });

  test('create encola en SyncQueue', () async {
    await sut.create(newReport(), []);

    final pendingCount = await db.syncQueueDao.watchPendingCount().first;
    expect(pendingCount, greaterThan(0));
  });
  group('H40: createWithPhotos', () {
    const items = [DailyReportItem(inputId: 'input-1', quantity: 5, unit: 'L')];

    Future<List<String>> queueEntities() async {
      final rows = await db
          .customSelect('SELECT entity FROM sync_queue ORDER BY rowid')
          .get();
      return rows.map((r) => r.read<String>('entity')).toList();
    }

    test('saves the photo rows with the report, queued after it', () async {
      final id = await sut.createWithPhotos(
        newReport(),
        items,
        const ['/docs/photos/a.jpg', '/docs/photos/b.jpg'],
      );

      final photos = await (db.select(db.photos)
            ..orderBy([(t) => OrderingTerm(expression: t.orderIndex)]))
          .get();
      expect(photos.map((p) => p.entityType), ['DAILY_REPORT', 'DAILY_REPORT']);
      expect(photos.map((p) => p.entityId), [id, id]);
      expect(photos.map((p) => p.localPath),
          ['/docs/photos/a.jpg', '/docs/photos/b.jpg']);
      expect(photos.map((p) => p.orderIndex), [0, 1]);
      expect(await queueEntities(), ['DAILY_REPORT', 'PHOTO', 'PHOTO']);
      final queuedPhotoIds = (await (db.select(db.syncQueue)
                ..where((t) => t.entity.equals('PHOTO')))
              .get())
          .map((q) => q.entityId);
      expect(queuedPhotoIds, unorderedEquals(photos.map((p) => p.id)));
    });

    test('a failing photo insert leaves no report, item, photo or queue row',
        () async {
      await db.customStatement(
        "CREATE TRIGGER fail_photo BEFORE INSERT ON photos "
        "BEGIN SELECT RAISE(ABORT, 'disk I/O error'); END;",
      );

      await expectLater(
        sut.createWithPhotos(newReport(), items, const ['/docs/photos/a.jpg']),
        throwsA(anything),
      );

      expect(await db.select(db.dailyReports).get(), isEmpty);
      expect(await db.select(db.dailyReportItems).get(), isEmpty);
      expect(await db.select(db.photos).get(), isEmpty);
      expect(await db.select(db.syncQueue).get(), isEmpty);
    });

    test('create keeps saving a report without photos', () async {
      await sut.create(newReport(), items);

      expect(await db.select(db.dailyReports).get(), hasLength(1));
      expect(await db.select(db.photos).get(), isEmpty);
      expect(await queueEntities(), ['DAILY_REPORT']);
    });
  });
}
