import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/models/machine_service_counter.dart';
import 'package:mobile/domain/models/machine_usage.dart';
import 'package:mobile/domain/models/maintenance_notice.dart';
import 'package:mobile/domain/usecases/watch_maintenance_notices_usecase.dart';

import 'fakes.dart';

void main() {
  late FakeMachineServiceCounterRepository counters;
  late FakeMachineUsageRepository usages;
  late FakeUnsentRecordReader unsent;
  late WatchMaintenanceNoticesUseCase sut;

  MachineServiceCounter counter(
    String id, {
    String companyId = 'c1',
    double hours = 0,
    double hectares = 0,
    double? hoursLimit = 250,
    double? hectaresLimit,
    DateTime? lastServiceDay,
  }) => MachineServiceCounter(
    machineId: id,
    companyId: companyId,
    machineName: 'Machine $id',
    hours: hours,
    hectares: hectares,
    hoursLimit: hoursLimit,
    hectaresLimit: hectaresLimit,
    lastServiceDay: lastServiceDay,
    updatedAt: DateTime(2026, 12, 21, 9),
  );

  Future<void> addUsage(
    String id, {
    double? hours,
    double? hectares,
    DateTime? workDate,
  }) => usages.create(
    MachineUsage(
      id: id,
      machineId: 'm1',
      taskId: 't1',
      operatorId: 'o1',
      usageHours: hours,
      hectares: hectares,
      workDate: workDate ?? DateTime(2026, 12, 20),
    ),
  );

  setUp(() {
    counters = FakeMachineServiceCounterRepository();
    usages = FakeMachineUsageRepository();
    unsent = FakeUnsentRecordReader();
    sut = WatchMaintenanceNoticesUseCase(counters, usages, unsent);
  });

  test('a machine is noticed from 90 % of a limit, and reached at 100 %', () async {
    counters.rows = [
      counter('below', hours: 224.9),
      counter('near', hours: 225),
      counter('reached', hours: 250),
      counter('no-limit', hours: 900, hoursLimit: null),
    ];

    final notices = await sut.watchByCompany('c1').first;

    expect(notices.map((n) => (n.machineId, n.reached)), [
      ('reached', true),
      ('near', false),
    ]);
    expect(notices.first.limits.single.unit, UsageUnit.hours);
    expect(notices.first.limits.single.used, 250);
    expect(notices.first.limits.single.limit, 250);
    expect(notices.first.updatedAt, DateTime(2026, 12, 21, 9));
  });

  test('hours and hectares are checked on their own', () async {
    counters.rows = [
      counter('m1', hours: 10, hectares: 510, hectaresLimit: 500),
      counter('both', hours: 240, hectares: 500, hectaresLimit: 500),
    ];

    final notices = await sut.watchByCompany('c1').first;

    expect(notices.map((n) => n.machineId), ['both', 'm1']);
    expect(notices.first.limits.map((l) => (l.unit, l.reached)), [
      (UsageUnit.hours, false),
      (UsageUnit.hectares, true),
    ]);
    expect(notices.last.limits.single.unit, UsageUnit.hectares);
  });

  test('only the machines of the active firm are noticed', () async {
    counters.rows = [
      counter('m1', hours: 300),
      counter('m2', hours: 300, companyId: 'c2'),
    ];

    expect((await sut.watchByCompany('c1').first).single.machineId, 'm1');
    expect(await sut.watchByCompany(null).first, hasLength(2));
  });

  test('usage this phone has not sent yet adds to the downloaded counter', () async {
    counters.rows = [counter('m1', hours: 220)];
    await addUsage('waiting', hours: 6);
    await addUsage('sent', hours: 100);
    unsent.waiting = {'waiting'};

    final notice = (await sut.watchByCompany('c1').first).single;

    expect(notice.limits.single.used, 226);
  });

  test('a rejected usage does not add', () async {
    counters.rows = [counter('m1', hours: 220)];
    await addUsage('bad', hours: 100);
    unsent.rejected = {'bad'};

    expect(await sut.watchByCompany('c1').first, isEmpty);
  });

  test('unsent usage up to the day of the last service does not add', () async {
    counters.rows = [
      counter('m1', hours: 220, lastServiceDay: DateTime(2026, 12, 20)),
    ];
    await addUsage('same-day', hours: 50, workDate: DateTime(2026, 12, 20, 15));
    await addUsage('after', hours: 10, workDate: DateTime(2026, 12, 21));
    unsent.waiting = {'same-day', 'after'};

    final notice = (await sut.watchByCompany('c1').first).single;

    expect(notice.limits.single.used, 230);
  });
}
