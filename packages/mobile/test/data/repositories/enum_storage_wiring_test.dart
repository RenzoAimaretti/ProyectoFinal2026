import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/drift_daily_report_repository.dart';
import 'package:mobile/data/repositories/drift_machine_activity_repository.dart';
import 'package:mobile/data/repositories/drift_photo_repository.dart';
import 'package:mobile/data/repositories/drift_reception_repository.dart';
import 'package:mobile/data/repositories/sync_queue_writer.dart';
import 'package:mobile/data/services/app_database.dart' show AppDatabase;
import 'package:mobile/domain/models/daily_report.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/machine_activity.dart';
import 'package:mobile/domain/models/photo.dart';
import 'package:mobile/domain/models/reception.dart';

/// Regression (H7): the repositories write the same enum text to SQLite as
/// before the constants were renamed to lowerCamelCase. Complements
/// `test/data/models/enum_storage_text_test.dart`, which pins the converters;
/// this one pins that every repository goes through them.
void main() {
  late AppDatabase db;

  setUp(() async {
    db = AppDatabase.forTesting(NativeDatabase.memory());
    await db.customStatement('PRAGMA foreign_keys = OFF');
  });

  tearDown(() => db.close());

  Future<List<String>> column(String sql, String name) async {
    final rows = await db.customSelect(sql).get();
    return rows.map((r) => r.data[name] as String).toList()..sort();
  }

  test('daily report status is stored as its SCREAMING text', () async {
    final reports = DriftDailyReportRepository(db);
    for (final status in DailyReportStatus.values) {
      await reports.createWithPhotos(
        DailyReport(
          operatorId: 'op',
          companyId: 'c',
          taskId: 't',
          lotId: 'l',
          laborTypeId: 'lt',
          date: DateTime.utc(2026, 1, 1),
          hectares: 1,
          hours: 2,
          status: status,
        ),
        const [DailyReportItem(inputId: 'i', quantity: 1, unit: 'kg')],
        const [],
      );
    }

    expect(
      await column('SELECT status FROM daily_reports', 'status'),
      ['APPROVED', 'PENDING_APPROVAL', 'REJECTED'],
    );
    expect(
      await reports.watchByFilter(status: DailyReportStatus.pendingApproval)
          .first,
      hasLength(1),
    );
  });

  test('reception status is stored as its SCREAMING text', () async {
    final receptions = DriftReceptionRepository(db);
    for (final status in ReceptionStatus.values) {
      await receptions.createWithPhotos(
        Reception(clientId: 'cl', date: DateTime.utc(2026, 1, 2), status: status),
        const [ReceptionItem(inputId: 'i', quantity: 3, unit: 'l')],
        const [],
      );
    }

    expect(
      await column('SELECT status FROM receptions', 'status'),
      ['PENDING_VALIDATION', 'REJECTED', 'VALIDATED'],
    );
  });

  test('machine activity type is stored as its SCREAMING text', () async {
    final activities = DriftMachineActivityRepository(db);
    for (final type in MachineActivityType.values) {
      await activities.create(MachineActivity(
        id: 'ma-${type.index}',
        machineId: 'm',
        type: type,
        date: DateTime.utc(2026, 1, 3),
        liters: 1,
        companyId: 'c',
      ));
    }

    expect(
      await column('SELECT type FROM machine_activities', 'type'),
      ['FIELD_USAGE', 'FUEL', 'MAINTENANCE', 'REPAIR'],
    );
  });

  test('photo entity type and sync operation keep their stored text',
      () async {
    final photos = DriftPhotoRepository(db);
    for (final type in PhotoEntityType.values) {
      await photos.add(Photo(
        id: 'ph-${type.index}',
        entityType: type,
        entityId: 'e-${type.index}',
        localPath: '/p/${type.index}.jpg',
      ));
    }
    await db.customStatement('DELETE FROM sync_queue');
    for (final operation in SyncOperation.values) {
      await enqueueSync(
        db: db,
        entity: SyncEntity.machineUsage,
        entityId: 'mu-${operation.index}',
        operation: operation,
      );
    }

    expect(
      await column('SELECT entity_type FROM photos', 'entity_type'),
      ['DAILY_REPORT', 'RECEPTION'],
    );
    expect(
      await column('SELECT operation FROM sync_queue', 'operation'),
      ['CREATE', 'DELETE', 'UPDATE'],
    );
  });
}
