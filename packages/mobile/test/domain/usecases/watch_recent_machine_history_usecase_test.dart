import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/models/catalogs.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/machine_activity.dart';
import 'package:mobile/domain/usecases/list_machine_activities_usecase.dart';
import 'package:mobile/domain/usecases/list_machine_history_usecase.dart';
import 'package:mobile/domain/usecases/watch_recent_machine_history_usecase.dart';

import '../../clock_fakes.dart';
import 'fakes.dart';

void main() {
  late FakeMachineActivityRepository activities;
  late FakeUnsentRecordReader unsent;
  late WatchRecentMachineHistoryUseCase sut;

  Future<void> addFuel(String id, DateTime date) => activities.create(
    MachineActivity(
      id: id,
      machineId: 'm1',
      companyId: 'c1',
      type: MachineActivityType.fuel,
      date: date,
    ),
  );

  setUp(() {
    final day = DateTime(2026, 6, 15);
    activities = FakeMachineActivityRepository();
    unsent = FakeUnsentRecordReader();
    final machines = FakeMachineReader()
      ..seed(
        Machine(
          id: 'm1',
          companyId: 'c1',
          name: 'Tractor',
          status: MachineStatus.active,
          createdAt: day,
          updatedAt: day,
          version: 1,
          deleted: false,
        ),
      );
    sut = WatchRecentMachineHistoryUseCase(
      ListMachineHistoryUseCase(
        ListMachineActivitiesUseCase(activities),
        FakeMachineUsageRepository(),
        machines,
      ),
      unsent,
      FixedClock(DateTime(2026, 12, 31, 18)),
    );
  });

  test('keeps the last 30 days, counting whole days', () async {
    await addFuel('today', DateTime(2026, 12, 31, 8));
    await addFuel('day-30', DateTime(2026, 12, 1));
    await addFuel('day-31', DateTime(2026, 11, 30, 23));

    final rows = await sut.watchByCompany('c1').first;

    expect(rows.map((r) => r.id), ['today', 'day-30']);
  });

  test('an older record still waiting or rejected stays visible', () async {
    await addFuel('sent', DateTime(2026, 10, 1));
    await addFuel('waiting', DateTime(2026, 10, 2));
    await addFuel('rejected', DateTime(2026, 10, 3));
    unsent
      ..waiting = {'waiting'}
      ..rejected = {'rejected'};

    final rows = await sut.watchByCompany('c1').first;

    expect(rows.map((r) => r.id), ['rejected', 'waiting']);
  });
}
