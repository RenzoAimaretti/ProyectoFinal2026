import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/machine_activity.dart';
import 'package:mobile/domain/usecases/register_machine_activity_usecase.dart';

import '../../clock_fakes.dart';
import 'fakes.dart';

void main() {
  late FakeMachineActivityRepository activityRepo;
  late RegisterMachineActivityUseCase sut;

  setUp(() {
    activityRepo = FakeMachineActivityRepository();
    sut = RegisterMachineActivityUseCase(
      activityRepo,
      FixedClock(DateTime(2026, 6, 15, 10)),
    );
  });

  final today = DateTime(2026, 6, 15);

  test('stores the operator on the activity', () async {
    await sut.execute(
      MachineActivity(
        machineId: 'm-1',
        type: MachineActivityType.FUEL,
        date: today,
        liters: 50.0,
        companyId: 'company-1',
      ),
      operatorId: 'operator-1',
    );

    final stored = await activityRepo.watchByMachine('m-1').first;
    expect(stored.single.operatorId, 'operator-1');
  });

  group('FUEL', () {
    test('válido: litros > 0 + companyId', () async {
      await sut.execute(MachineActivity(
        machineId: 'm-1',
        type: MachineActivityType.FUEL,
        date: today,
        liters: 50.0,
        companyId: 'company-1',
      ), operatorId: 'op-1');

      // No error = success.
    });

    test('sin firma → InvalidMachineActivityException', () {
      expect(
        () => sut.execute(MachineActivity(
          machineId: 'm-1',
          type: MachineActivityType.FUEL,
          date: today,
          liters: 50.0,
          companyId: null,
        ), operatorId: 'op-1'),
        throwsA(isA<InvalidMachineActivityException>()),
      );
    });

    test('litros ≤ 0 → InvalidMachineActivityException', () {
      expect(
        () => sut.execute(MachineActivity(
          machineId: 'm-1',
          type: MachineActivityType.FUEL,
          date: today,
          liters: 0,
          companyId: 'company-1',
        ), operatorId: 'op-1'),
        throwsA(isA<InvalidMachineActivityException>()),
      );
    });
  });

  group('MAINTENANCE', () {
    test('válido: costo > 0 + descripción', () async {
      await sut.execute(MachineActivity(
        machineId: 'm-1',
        type: MachineActivityType.MAINTENANCE,
        date: today,
        cost: 1500.0,
        spareParts: 'Cambio de filtros',
      ), operatorId: 'op-1');
    });

    test('sin descripción → InvalidMachineActivityException', () {
      expect(
        () => sut.execute(MachineActivity(
          machineId: 'm-1',
          type: MachineActivityType.MAINTENANCE,
          date: today,
          cost: 1500.0,
          spareParts: null,
        ), operatorId: 'op-1'),
        throwsA(isA<InvalidMachineActivityException>()),
      );
    });

    test('costo ≤ 0 → InvalidMachineActivityException', () {
      expect(
        () => sut.execute(MachineActivity(
          machineId: 'm-1',
          type: MachineActivityType.MAINTENANCE,
          date: today,
          cost: 0,
          spareParts: 'Algo',
        ), operatorId: 'op-1'),
        throwsA(isA<InvalidMachineActivityException>()),
      );
    });
  });

  group('REPAIR', () {
    test('válido: costo > 0 + descripción', () async {
      await sut.execute(MachineActivity(
        machineId: 'm-1',
        type: MachineActivityType.REPAIR,
        date: today,
        cost: 5000.0,
        spareParts: 'Reparación del motor',
      ), operatorId: 'op-1');
    });
  });

  group('FIELD_USAGE', () {
    test('válido: horas > 0 + hectáreas > 0', () async {
      await sut.execute(MachineActivity(
        machineId: 'm-1',
        type: MachineActivityType.FIELD_USAGE,
        date: today,
        usageHours: 8.0,
        hectares: 50.0,
      ), operatorId: 'op-1');
    });

    test('horas ≤ 0 → InvalidMachineActivityException', () {
      expect(
        () => sut.execute(MachineActivity(
          machineId: 'm-1',
          type: MachineActivityType.FIELD_USAGE,
          date: today,
          usageHours: 0,
          hectares: 50.0,
        ), operatorId: 'op-1'),
        throwsA(isA<InvalidMachineActivityException>()),
      );
    });

    test('hectáreas ≤ 0 → InvalidMachineActivityException', () {
      expect(
        () => sut.execute(MachineActivity(
          machineId: 'm-1',
          type: MachineActivityType.FIELD_USAGE,
          date: today,
          usageHours: 8.0,
          hectares: 0,
        ), operatorId: 'op-1'),
        throwsA(isA<InvalidMachineActivityException>()),
      );
    });
  });

  group('validación general', () {
    test('fecha futura → InvalidMachineActivityException', () {
      final futureDate = DateTime(2026, 6, 16);
      expect(
        () => sut.execute(MachineActivity(
          machineId: 'm-1',
          type: MachineActivityType.FUEL,
          date: futureDate,
          liters: 50.0,
          companyId: 'company-1',
        ), operatorId: 'op-1'),
        throwsA(isA<InvalidMachineActivityException>().having(
          (e) => e.message,
          'message',
          'La fecha no puede ser futura.',
        )),
      );
    });

    test('H45: a later hour of today is not future (end of today)', () async {
      // The clock says 10:00; the activity is dated today at 18:00.
      await sut.execute(MachineActivity(
        machineId: 'm-1',
        type: MachineActivityType.FUEL,
        date: DateTime(2026, 6, 15, 18),
        liters: 50.0,
        companyId: 'company-1',
      ), operatorId: 'op-1');

      expect(await activityRepo.watchByMachine('m-1').first, hasLength(1));
    });

    test('H45: "future" is measured against the injected clock', () {
      // A date in the past of the real calendar is future for the clock.
      final clocked = RegisterMachineActivityUseCase(
        activityRepo,
        FixedClock(DateTime(2020, 1, 1, 10)),
      );
      expect(
        () => clocked.execute(MachineActivity(
          machineId: 'm-1',
          type: MachineActivityType.FUEL,
          date: DateTime(2020, 1, 2),
          liters: 50.0,
          companyId: 'company-1',
        ), operatorId: 'op-1'),
        throwsA(isA<InvalidMachineActivityException>()),
      );
    });
  });
}
