import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/machinery/machine_activity_form_view_model.dart';
import 'package:mobile/data/services/system_clock.dart';
import 'package:mobile/domain/models/catalogs.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/machine_activity.dart';
import 'package:mobile/domain/usecases/register_machine_activity_usecase.dart';

import '../../domain/usecases/fakes.dart';

void main() {
  late FakeMachineActivityRepository activityRepo;
  late FakeMachineReader machineReader;
  late FakeCompanyReader companyReader;
  late MachineActivityFormViewModel sut;

  setUp(() {
    activityRepo = FakeMachineActivityRepository();
    machineReader = FakeMachineReader();
    companyReader = FakeCompanyReader();
    final registerUseCase = RegisterMachineActivityUseCase(
      activityRepo,
      const SystemClock(),
    );

    sut = MachineActivityFormViewModel(
      registerUseCase: registerUseCase,
      operatorId: 'op-1',
      machineReader: machineReader,
      companyReader: companyReader,
    );
  });

  test('register delega al use case y toglea isSaving', () async {
    expect(sut.isSaving, isFalse);

    final activity = MachineActivity(
      machineId: 'm-1',
      type: MachineActivityType.FUEL,
      date: DateTime(2026, 6, 15),
      liters: 50.0,
      companyId: 'company-1',
    );

    await sut.register(activity);

    // Tras completar, isSaving vuelve a false.
    expect(sut.isSaving, isFalse);
  });

  test('register notifica listeners al cambiar isSaving', () async {
    final notifications = <bool>[];
    sut.addListener(() => notifications.add(sut.isSaving));

    await sut.register(MachineActivity(
      machineId: 'm-1',
      type: MachineActivityType.FUEL,
      date: DateTime(2026, 6, 15),
      liters: 50.0,
      companyId: 'company-1',
    ));

    // Debe haber notificado al menos 2 veces: true (start) + false (end).
    expect(notifications, contains(true));
    expect(notifications.last, isFalse);
  });

  test('register stores the operator the view model was built with (H50)',
      () async {
    sut = MachineActivityFormViewModel(
      registerUseCase: RegisterMachineActivityUseCase(
        activityRepo,
        const SystemClock(),
      ),
      operatorId: 'operator-2',
      machineReader: machineReader,
      companyReader: companyReader,
    );
    await sut.register(MachineActivity(
      machineId: 'm-1',
      type: MachineActivityType.FUEL,
      date: DateTime(2026, 6, 15),
      liters: 50.0,
      companyId: 'company-1',
    ));

    expect(sut.operatorId, 'operator-2');
    final stored = await activityRepo.watchByMachine('m-1').first;
    expect(stored.single.operatorId, 'operator-2');
  });

  test('machines expone stream del MachineReader', () async {
    final result = await sut.machinesFor(null).first;
    expect(result, isEmpty);
  });

  Machine machine(String id, String companyId) => Machine(
        id: id,
        companyId: companyId,
        name: 'Machine $id',
        status: MachineStatus.ACTIVE,
        createdAt: DateTime(2026, 1, 1),
        updatedAt: DateTime(2026, 1, 1),
        version: 1,
        deleted: false,
      );

  test('H81: with a firm selected only that firm\'s machines are offered '
      '(the server rejects an activity on another firm\'s machine)', () async {
    machineReader
      ..seed(machine('m-eliggi', 'comp-eliggi'))
      ..seed(machine('m-tufoni', 'comp-eliggi-tufoni'));

    final machines = await sut.machinesFor('comp-eliggi-tufoni').first;

    expect(machines.map((m) => m.id), ['m-tufoni']);
  });

  test('H81: without a firm every machine is still offered', () async {
    machineReader
      ..seed(machine('m-eliggi', 'comp-eliggi'))
      ..seed(machine('m-tufoni', 'comp-eliggi-tufoni'));

    final machines = await sut.machinesFor(null).first;

    expect(machines.map((m) => m.id), ['m-eliggi', 'm-tufoni']);
  });

  test('companies expone stream del CompanyReader', () async {
    final result = await sut.companies.first;
    expect(result, isEmpty);
  });

  test('H29: keeps offering machines in maintenance (a maintenance '
      'activity is recorded on them)', () async {
    machineReader.seed(Machine(
      id: 'm-maint',
      companyId: 'c-1',
      name: 'Agrale 5020',
      status: MachineStatus.MAINTENANCE,
      createdAt: DateTime(2026, 1, 1),
      updatedAt: DateTime(2026, 1, 1),
      version: 1,
      deleted: false,
    ));

    final machines = await sut.machinesFor('c-1').first;

    expect(machines.map((m) => m.id), ['m-maint']);
  });
}
