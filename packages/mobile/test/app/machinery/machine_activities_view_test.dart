import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/machinery/machine_activities_view.dart';
import 'package:mobile/domain/models/catalogs.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/machine_activity.dart';
import 'package:mobile/domain/models/machine_service_counter.dart';
import 'package:mobile/domain/models/machine_usage.dart';
import 'package:mobile/presentation/components/cards/list_item_tile.dart';

import '../../domain/usecases/fakes.dart';
import 'machine_activities_fixture.dart';

void main() {
  testWidgets('shows task usage alongside existing activity labels', (tester) async {
    final day = DateTime(2026, 6, 15);
    final activities = FakeMachineActivityRepository();
    final usages = FakeMachineUsageRepository();
    final machines = FakeMachineReader();
    machines.seed(Machine(
      id: 'm1', companyId: 'c1', name: 'Tractor', status: MachineStatus.active,
      createdAt: day, updatedAt: day, version: 1, deleted: false,
    ));
    for (final type in MachineActivityType.values) {
      await activities.create(MachineActivity(
        id: type.name, machineId: 'm1', companyId: 'c1',
        type: type, date: day,
      ));
    }
    await usages.create(MachineUsage(
      id: 'usage', machineId: 'm1', taskId: 't1', operatorId: 'o1',
      workDate: day.add(const Duration(days: 1)),
    ));
    final vm = buildMachineActivitiesViewModel(
      activities: activities, usages: usages, machines: machines,
    )..setCompany('c1');
    addTearDown(vm.dispose);
    await tester.pumpWidget(MaterialApp(home: Scaffold(
      body: MachineActivitiesView(viewModel: vm),
    )));
    await tester.pumpAndSettle();

    expect(find.textContaining('Uso por tarea'), findsOneWidget);
    expect(find.textContaining('Combustible'), findsOneWidget);
    expect(find.textContaining('Mantenimiento preventivo'), findsOneWidget);
    expect(find.textContaining('Mantenimiento correctivo'), findsOneWidget);
    expect(find.textContaining('Uso en campo'), findsOneWidget);
    expect(find.text('Tractor'), findsOneWidget);
    expect(find.byType(ListItemTile), findsWidgets);
  });

  testWidgets('H59: a record the server rejected is marked in the list', (
    tester,
  ) async {
    final day = DateTime(2026, 6, 15);
    final activities = FakeMachineActivityRepository();
    final usages = FakeMachineUsageRepository();
    final machines = FakeMachineReader();
    machines.seed(Machine(
      id: 'm1', companyId: 'c1', name: 'Tractor', status: MachineStatus.active,
      createdAt: day, updatedAt: day, version: 1, deleted: false,
    ));
    await usages.create(MachineUsage(
      id: 'usage-bad', machineId: 'm1', taskId: 't1', operatorId: 'o1',
      workDate: day,
    ));
    await usages.create(MachineUsage(
      id: 'usage-ok', machineId: 'm1', taskId: 't1', operatorId: 'o1',
      workDate: day.add(const Duration(days: 1)),
    ));
    final vm = buildMachineActivitiesViewModel(
      activities: activities, usages: usages, machines: machines,
    )..setCompany('c1');
    addTearDown(vm.dispose);
    await tester.pumpWidget(MaterialApp(home: Scaffold(
      body: MachineActivitiesView(
        viewModel: vm,
        rejectedIds: Stream.value({'usage-bad'}),
      ),
    )));
    await tester.pumpAndSettle();

    expect(find.byType(ListItemTile), findsNWidgets(2));
    expect(find.text('Error de envío'), findsOneWidget);
    final badTile = find.ancestor(
      of: find.text('Error de envío'),
      matching: find.byType(ListItemTile),
    );
    expect(
      find.descendant(of: badTile, matching: find.textContaining('15/06/2026')),
      findsOneWidget,
    );
  });

  group('maintenance notices (R021)', () {
    MachineServiceCounter counter(
      String id, {
      required double hours,
      double hectares = 0,
      double? hectaresLimit,
      String companyId = 'c1',
    }) => MachineServiceCounter(
      machineId: id,
      companyId: companyId,
      machineName: 'Tractor $id',
      hours: hours,
      hectares: hectares,
      hoursLimit: 1250,
      hectaresLimit: hectaresLimit,
      updatedAt: DateTime(2026, 6, 18, 9),
    );

    Future<void> pump(
      WidgetTester tester, {
      required List<MachineServiceCounter> counters,
      DateTime? fuelDate,
      String company = 'c1',
    }) async {
      final day = DateTime(2026, 6, 15);
      final activities = FakeMachineActivityRepository();
      final machines = FakeMachineReader()
        ..seed(Machine(
          id: 'm1', companyId: 'c1', name: 'Tractor m1',
          status: MachineStatus.active,
          createdAt: day, updatedAt: day, version: 1, deleted: false,
        ));
      if (fuelDate != null) {
        await activities.create(MachineActivity(
          id: 'fuel', machineId: 'm1', companyId: 'c1',
          type: MachineActivityType.fuel, date: fuelDate,
        ));
      }
      final vm = buildMachineActivitiesViewModel(
        activities: activities,
        usages: FakeMachineUsageRepository(),
        machines: machines,
        counters: FakeMachineServiceCounterRepository()..rows = counters,
      )..setCompany(company);
      addTearDown(vm.dispose);
      await tester.pumpWidget(MaterialApp(home: Scaffold(
        body: MachineActivitiesView(viewModel: vm),
      )));
      await tester.pumpAndSettle();
    }

    testWidgets('are shown above the recent records, reached ones first', (
      tester,
    ) async {
      await pump(
        tester,
        counters: [
          counter('m2', hours: 1200),
          counter('m1', hours: 1262.5, hectares: 460, hectaresLimit: 500),
        ],
        fuelDate: DateTime(2026, 6, 15),
      );

      expect(find.text('Mantenimiento'), findsOneWidget);
      expect(
        find.text('Uso desde el último service. Actualizado el 18/06/2026.'),
        findsOneWidget,
      );
      expect(find.text('1.262,5 h de 1.250 h\n460 ha de 500 ha'), findsOneWidget);
      expect(find.text('1.200 h de 1.250 h'), findsOneWidget);
      expect(find.text('Alcanzado'), findsOneWidget);
      expect(find.text('Próximo'), findsOneWidget);
      double top(String text) => tester.getTopLeft(find.text(text)).dy;
      expect(top('Alcanzado'), lessThan(top('Próximo')));
      expect(top('Próximo'), lessThan(top('Registros recientes')));
      expect(find.textContaining('Combustible'), findsOneWidget);
    });

    testWidgets('stay on screen when there are no recent records', (
      tester,
    ) async {
      await pump(tester, counters: [counter('m1', hours: 1300)]);

      expect(find.text('Alcanzado'), findsOneWidget);
      expect(find.text('Registros recientes'), findsOneWidget);
      expect(
        find.text('No cargaste actividades en los últimos 30 días.'),
        findsOneWidget,
      );
    });

    testWidgets('are left out when no machine needs maintenance', (
      tester,
    ) async {
      await pump(
        tester,
        counters: [
          counter('m1', hours: 100),
          counter('m2', hours: 1300, companyId: 'c2'),
        ],
        fuelDate: DateTime(2026, 6, 15),
      );

      expect(find.text('Mantenimiento'), findsNothing);
      expect(find.text('Registros recientes'), findsOneWidget);
      expect(find.byType(ListItemTile), findsOneWidget);
    });

    testWidgets('with only older records the screen says so', (tester) async {
      await pump(tester, counters: [], fuelDate: DateTime(2026, 4, 1));

      expect(
        find.text('Sin actividades de maquinaria en los últimos 30 días'),
        findsOneWidget,
      );
      expect(find.byType(ListItemTile), findsNothing);
    });
  });
}
