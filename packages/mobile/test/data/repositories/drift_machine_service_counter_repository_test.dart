import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/drift_machine_service_counter_repository.dart';
import 'package:mobile/data/repositories/drift_unsent_record_reader.dart';
import 'package:mobile/data/services/app_database.dart';
import 'package:mobile/domain/models/machine_service_counter.dart';

import 'drift_test_helper.dart';

void main() {
  late AppDatabase db;

  setUp(() => db = createTestDatabase());
  tearDown(() => db.close());

  MachineServiceCounter counter(String id, {double hours = 10}) =>
      MachineServiceCounter(
        machineId: id,
        companyId: 'c1',
        machineName: 'Tractor $id',
        hours: hours,
        hectares: 3.5,
        hoursLimit: 250,
        lastServiceDay: DateTime(2026, 9, 3),
        updatedAt: DateTime(2026, 12, 21, 9),
      );

  test('replaceWith stores the new counters and removes the missing ones', () async {
    final repository = DriftMachineServiceCounterRepository(db);
    await repository.replaceWith([counter('m1'), counter('m2')]);
    await repository.replaceWith([counter('m1', hours: 20)]);

    final row = (await repository.watchAll().first).single;

    expect(row.machineId, 'm1');
    expect(row.companyId, 'c1');
    expect(row.machineName, 'Tractor m1');
    expect(row.hours, 20);
    expect(row.hectares, 3.5);
    expect(row.hoursLimit, 250);
    expect(row.hectaresLimit, isNull);
    expect(row.lastServiceDay, DateTime(2026, 9, 3));
    expect(row.updatedAt, DateTime(2026, 12, 21, 9));
  });

  test('the unsent ids follow the queue, with the rejected ones apart', () async {
    final reader = DriftUnsentRecordReader(db);
    for (final (id, status) in [
      ('pending', 'PENDING'),
      ('processing', 'PROCESSING'),
      ('failed', 'FAILED'),
    ]) {
      await db.into(db.syncQueue).insert(
        SyncQueueCompanion.insert(
          entity: 'MACHINE_USAGE',
          entityId: id,
          operation: 'CREATE',
          status: Value(status),
        ),
      );
    }

    expect(await reader.watchWaitingIds().first, {'pending', 'processing'});
    expect(await reader.watchUnsentIds().first, {
      'pending',
      'processing',
      'failed',
    });
  });
}
