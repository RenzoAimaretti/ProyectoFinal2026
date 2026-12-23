import 'package:drift/drift.dart';

import '../../domain/models/machine_service_counter.dart';
import '../../domain/repositories/machine_service_counter_repository.dart';
import '../services/app_database.dart';

/// Last downloaded service counters, in the `machine_service_counters` table.
class DriftMachineServiceCounterRepository
    implements MachineServiceCounterRepository {
  DriftMachineServiceCounterRepository(this._db);

  final AppDatabase _db;

  @override
  Stream<List<MachineServiceCounter>> watchAll() {
    return _db.select(_db.machineServiceCounters).watch().map(
      (rows) => [
        for (final row in rows)
          MachineServiceCounter(
            machineId: row.machineId,
            companyId: row.companyId,
            machineName: row.machineName,
            hours: row.hours,
            hectares: row.hectares,
            hoursLimit: row.hoursLimit,
            hectaresLimit: row.hectaresLimit,
            lastServiceDay: row.lastServiceDay,
            updatedAt: row.updatedAt,
          ),
      ],
    );
  }

  @override
  Future<void> replaceWith(List<MachineServiceCounter> counters) {
    return _db.transaction(() async {
      await _db.delete(_db.machineServiceCounters).go();
      await _db.batch((batch) {
        batch.insertAll(_db.machineServiceCounters, [
          for (final counter in counters)
            MachineServiceCountersCompanion.insert(
              machineId: counter.machineId,
              companyId: counter.companyId,
              machineName: counter.machineName,
              hours: counter.hours,
              hectares: counter.hectares,
              hoursLimit: Value(counter.hoursLimit),
              hectaresLimit: Value(counter.hectaresLimit),
              lastServiceDay: Value(counter.lastServiceDay),
              updatedAt: counter.updatedAt,
            ),
        ]);
      });
    });
  }
}
