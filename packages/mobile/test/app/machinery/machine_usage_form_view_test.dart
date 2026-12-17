import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/common/user_message.dart';
import 'package:mobile/app/machinery/machine_usage_form_view.dart';
import 'package:mobile/app/machinery/machine_usage_form_view_model.dart';
import 'package:mobile/core/utils/decimal_parser.dart';
import 'package:mobile/data/services/system_clock.dart';
import 'package:mobile/domain/models/catalogs.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/machine_usage.dart';
import 'package:mobile/domain/models/task.dart';
import 'package:mobile/domain/usecases/register_machine_usage_usecase.dart';
import 'package:mobile/presentation/components/buttons/primary_button.dart';
import 'package:mobile/presentation/components/inputs/custom_text_field.dart';

import '../../domain/usecases/fakes.dart';
import '../common/save_gate.dart';

/// Usage repository whose save can fail or wait, through a [SaveGate].
class _GatedMachineUsageRepository extends FakeMachineUsageRepository {
  final gate = SaveGate();

  @override
  Future<void> create(MachineUsage usage) async {
    await gate.pass();
    await super.create(usage);
  }
}

Finder _numberField(String label) => find.descendant(
      of: find.widgetWithText(CustomTextField, label),
      matching: find.byType(TextField),
    );

void main() {
  final now = DateTime(2026, 1, 1);

  Future<void> pumpForm(WidgetTester tester, {bool withNames = false}) async {
    final tasks = FakeTaskReader()
      ..seed(const Task(
        id: 'task-long-identifier',
        lotId: 'lot-1',
        laborTypeId: 'labor-1',
        status: TaskStatus.IN_PROGRESS,
      ));
    final lots = FakeLotReader()
      ..seed(Lot(
        id: 'lot-1', farmId: 'farm-1', name: 'Lote 1', area: 5,
        active: true, createdAt: now, updatedAt: now, version: 1,
        deleted: false,
      ));
    final labors = FakeLaborTypeReader()
      ..seed(LaborType(
        id: 'labor-1', name: 'Siembra', createdAt: now,
        updatedAt: now, version: 1, deleted: false,
      ));
    final viewModel = MachineUsageFormViewModel(
      registerUseCase: RegisterMachineUsageUseCase(
        FakeMachineUsageRepository(), tasks, const SystemClock(),
      ),
      taskReader: tasks,
      machineReader: FakeMachineReader(),
      lotReader: withNames ? lots : null,
      laborTypeReader: withNames ? labors : null,
      operatorId: 'operator-1',
    );
    await tester.pumpWidget(MaterialApp(
      home: MachineUsageFormView(viewModel: viewModel),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(DropdownButtonFormField<String>).first);
    await tester.pumpAndSettle();
  }

  testWidgets('muestra labor y lote para una tarea del catálogo', (tester) async {
    await pumpForm(tester, withNames: true);
    expect(find.text('Siembra · Lote 1'), findsWidgets);
    expect(find.text('Tarea task-lon'), findsNothing);
    await tester.tap(find.text('Siembra · Lote 1').last);
    await tester.pumpAndSettle();
    expect(find.text('Siembra · Lote 1'), findsOneWidget);
  });

  testWidgets('conserva el identificador corto sin lectores de catálogo',
      (tester) async {
    await pumpForm(tester);
    expect(find.text('Tarea task-lon'), findsWidgets);
  });

  // Fields in order: Fecha, Hectáreas, Horas de uso, Observaciones (H15).
  ({MachineUsageFormViewModel viewModel, FakeMachineUsageRepository repository})
      buildViewModel({FakeMachineUsageRepository? repository}) {
    final tasks = FakeTaskReader()
      ..seed(const Task(
        id: 'task-1',
        lotId: 'lot-1',
        laborTypeId: 'labor-1',
        status: TaskStatus.IN_PROGRESS,
      ));
    final machines = FakeMachineReader()
      ..seed(Machine(
        id: 'machine-1', companyId: 'company-1', name: 'Tractor',
        status: MachineStatus.ACTIVE, createdAt: now, updatedAt: now,
        version: 1, deleted: false,
      ));
    repository ??= FakeMachineUsageRepository();
    final viewModel = MachineUsageFormViewModel(
      registerUseCase: RegisterMachineUsageUseCase(
        repository,
        tasks,
        const SystemClock(),
      ),
      taskReader: tasks,
      machineReader: machines,
      operatorId: 'operator-1',
    );
    return (viewModel: viewModel, repository: repository);
  }

  group('H15/H16 — same look as the other forms', () {
    Future<void> pumpPlain(WidgetTester tester) async {
      await tester.pumpWidget(MaterialApp(
        home: MachineUsageFormView(viewModel: buildViewModel().viewModel),
      ));
      await tester.pumpAndSettle();
    }

    testWidgets('the date starts as today, editable', (tester) async {
      await pumpPlain(tester);

      final today = DateTime.now();
      final text = '${today.day.toString().padLeft(2, '0')}/'
          '${today.month.toString().padLeft(2, '0')}/${today.year}';
      final dateField = tester.widget<TextField>(find.byType(TextField).first);
      expect(dateField.controller!.text, text);
      expect(dateField.readOnly, isFalse);
    });

    testWidgets('Hectáreas comes before Horas de uso', (tester) async {
      await pumpPlain(tester);

      expect(
        tester.getTopLeft(find.widgetWithText(CustomTextField, 'Hectáreas')).dx,
        lessThan(tester
            .getTopLeft(find.widgetWithText(CustomTextField, 'Horas de uso'))
            .dx),
      );
    });

    testWidgets('the hectares hint uses a decimal comma', (tester) async {
      await pumpPlain(tester);

      expect(
        tester
            .widget<CustomTextField>(
                find.widgetWithText(CustomTextField, 'Hectáreas'))
            .hint,
        '0,0',
      );
    });

    testWidgets('a future date is rejected with the domain message',
        (tester) async {
      final setup = buildViewModel();
      await tester.pumpWidget(MaterialApp(
        home: MachineUsageFormView(viewModel: setup.viewModel),
      ));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Seleccionar tarea...'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tarea task-1').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Seleccionar máquina...'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tractor').last);
      await tester.pumpAndSettle();
      final tomorrow = DateTime.now().add(const Duration(days: 1));
      await tester.enterText(
        find.byType(TextField).at(0),
        '${tomorrow.day.toString().padLeft(2, '0')}/'
        '${tomorrow.month.toString().padLeft(2, '0')}/${tomorrow.year}',
      );
      await tester.enterText(find.byType(TextField).at(1), '5');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Guardar uso'));
      await tester.tap(find.text('Guardar uso'));
      await tester.pumpAndSettle();

      expect(find.text('La fecha no puede ser futura.'), findsOneWidget);
      expect(setup.repository.usages, isEmpty);
    });
  });

  testWidgets('H43: hours typed with a decimal comma are saved as a decimal',
      (tester) async {
    final setup = buildViewModel();
    await tester.pumpWidget(MaterialApp(
      home: MachineUsageFormView(viewModel: setup.viewModel),
    ));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Seleccionar tarea...'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Tarea task-1').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Seleccionar máquina...'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Tractor').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).at(0), '01/03/2026');
    await tester.enterText(find.byType(TextField).at(1), '3,75');
    await tester.enterText(find.byType(TextField).at(2), '12,5');
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Guardar uso'));
    await tester.tap(find.text('Guardar uso'));
    await tester.pumpAndSettle();

    expect(setup.repository.usages, hasLength(1));
    expect(setup.repository.usages.single.usageHours, 12.5);
    expect(setup.repository.usages.single.hectares, 3.75);
  });

  group('H13 — leaving the machine usage form', () {
    Future<void> openForm(WidgetTester tester) async {
      final setup = buildViewModel();
      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) =>
                        MachineUsageFormView(viewModel: setup.viewModel),
                  ),
                ),
                child: const Text('Abrir'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Abrir'));
      await tester.pumpAndSettle();
    }

    testWidgets('an untouched form closes without asking', (tester) async {
      await openForm(tester);

      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('Uso de Maquinaria'), findsNothing);
    });

    testWidgets('typed hours make back ask before discarding',
        (tester) async {
      await openForm(tester);

      await tester.enterText(find.byType(TextField).at(2), '12.5');
      await tester.pumpAndSettle();
      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.text('¿Descartar los datos cargados?'), findsOneWidget);
      expect(find.text('Uso de Maquinaria'), findsOneWidget);

      await tester.tap(find.text('Seguir editando'));
      await tester.pumpAndSettle();
      expect(find.text('12.5'), findsOneWidget);
    });

    testWidgets('a selected machine also counts as unsaved data',
        (tester) async {
      await openForm(tester);

      await tester.tap(find.text('Seleccionar máquina...'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tractor').last);
      await tester.pumpAndSettle();
      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.text('¿Descartar los datos cargados?'), findsOneWidget);
    });
  });

  group('H57 — happy-path save', () {
    testWidgets('valid data is saved through the use case and the form closes',
        (tester) async {
      final setup = buildViewModel();
      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) =>
                        MachineUsageFormView(viewModel: setup.viewModel),
                  ),
                ),
                child: const Text('Abrir'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Abrir'));
      await tester.pumpAndSettle();

      // Dropdowns in order: Tarea, Máquina.
      final dropdowns = find.byType(DropdownButtonFormField<String>);
      await tester.tap(dropdowns.first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tarea task-1').last);
      await tester.pumpAndSettle();
      await tester.tap(dropdowns.at(1));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tractor').last);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).at(0), '01/03/2026');
      await tester.enterText(find.byType(TextField).at(1), '20');
      await tester.enterText(find.byType(TextField).at(2), '8');
      await tester.enterText(find.byType(TextField).at(3), '  Sin novedades  ');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Guardar uso'));
      await tester.tap(find.text('Guardar uso'));
      await tester.pumpAndSettle();

      final usage = setup.repository.usages.single;
      expect(usage.taskId, 'task-1');
      expect(usage.machineId, 'machine-1');
      expect(usage.operatorId, 'operator-1');
      expect(usage.workDate, DateTime(2026, 3, 1));
      expect(usage.usageHours, 8);
      expect(usage.hectares, 20);
      expect(usage.observations, 'Sin novedades');

      expect(find.text('Uso de Maquinaria'), findsNothing);
      expect(find.text('Abrir'), findsOneWidget);
    });
  });

  group('H44/H51 — saving fails or takes a while', () {
    Future<_GatedMachineUsageRepository> openFilledForm(
      WidgetTester tester,
    ) async {
      final repository = _GatedMachineUsageRepository();
      final setup = buildViewModel(repository: repository);
      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) =>
                        MachineUsageFormView(viewModel: setup.viewModel),
                  ),
                ),
                child: const Text('Abrir'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Abrir'));
      await tester.pumpAndSettle();

      final dropdowns = find.byType(DropdownButtonFormField<String>);
      await tester.tap(dropdowns.first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tarea task-1').last);
      await tester.pumpAndSettle();
      await tester.tap(dropdowns.at(1));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tractor').last);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).at(0), '01/03/2026');
      await tester.enterText(find.byType(TextField).at(1), '8');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Guardar uso'));
      return repository;
    }

    testWidgets('a raw storage error shows the generic message, no path',
        (tester) async {
      final repository = await openFilledForm(tester);
      repository.gate.error = rawStorageError;

      await tester.tap(find.text('Guardar uso'));
      await tester.pumpAndSettle();

      expect(find.text(genericErrorMessage), findsOneWidget);
      expect(find.textContaining(rawStoragePath), findsNothing);
      expect(find.text('Uso de Maquinaria'), findsOneWidget);
    });

    testWidgets('back is blocked while saving and the save completes',
        (tester) async {
      final repository = await openFilledForm(tester);
      repository.gate.hold();

      await tester.tap(find.text('Guardar uso'));
      await tester.pump();
      await tester.pageBack();
      await tester.pump(const Duration(milliseconds: 500));

      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('Uso de Maquinaria'), findsOneWidget);

      repository.gate.release();
      await tester.pumpAndSettle();

      expect(repository.usages, hasLength(1));
      expect(find.text('Uso de Maquinaria'), findsNothing);
      expect(find.text('Abrir'), findsOneWidget);
    });
  });

  group('the firm has no active machine', () {
    Future<void> pumpWith(
      WidgetTester tester, {
      String? companyId,
      List<Machine> machines = const [],
    }) async {
      final tasks = FakeTaskReader()
        ..seed(const Task(
          id: 'task-1',
          lotId: 'lot-1',
          laborTypeId: 'labor-1',
          status: TaskStatus.IN_PROGRESS,
        ));
      final reader = FakeMachineReader();
      machines.forEach(reader.seed);
      final viewModel = MachineUsageFormViewModel(
        registerUseCase: RegisterMachineUsageUseCase(
          FakeMachineUsageRepository(),
          tasks,
          const SystemClock(),
        ),
        taskReader: tasks,
        machineReader: reader,
        operatorId: 'operator-1',
        companyId: companyId,
      );
      await tester.pumpWidget(MaterialApp(
        home: MachineUsageFormView(viewModel: viewModel),
      ));
      await tester.pumpAndSettle();
    }

    testWidgets('a firm with no active machine says so in the dropdown',
        (tester) async {
      final now = DateTime(2026);
      await pumpWith(tester, companyId: 'company-2', machines: [
        Machine(
          id: 'machine-1', companyId: 'company-1', name: 'Tractor',
          status: MachineStatus.ACTIVE, createdAt: now, updatedAt: now,
          version: 1, deleted: false,
        ),
      ]);

      expect(
        find.text('No hay máquinas activas para esta firma'),
        findsOneWidget,
      );
      expect(find.text('Seleccionar máquina...'), findsNothing);
    });

    testWidgets('with no firm chosen and no machine, it says none is active',
        (tester) async {
      await pumpWith(tester);

      expect(find.text('No hay máquinas activas'), findsOneWidget);
      expect(find.text('Seleccionar máquina...'), findsNothing);
    });

    testWidgets('with machines, the hint still asks to pick one',
        (tester) async {
      final now = DateTime(2026);
      await pumpWith(tester, companyId: 'company-1', machines: [
        Machine(
          id: 'machine-1', companyId: 'company-1', name: 'Tractor',
          status: MachineStatus.ACTIVE, createdAt: now, updatedAt: now,
          version: 1, deleted: false,
        ),
      ]);

      expect(find.text('Seleccionar máquina...'), findsOneWidget);
    });
  });

  group('H78 — decimal comma', () {
    testWidgets('a number with a dot says to use the comma', (tester) async {
      final setup = buildViewModel();
      await tester.pumpWidget(MaterialApp(
        home: MachineUsageFormView(viewModel: setup.viewModel),
      ));
      await tester.pumpAndSettle();

      await tester.enterText(_numberField('Horas de uso'), '12.5');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(PrimaryButton));
      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();

      expect(find.text(decimalCommaMessage), findsOneWidget);
      expect(await setup.repository.watchByMachine('machine-1').first, isEmpty);
    });
  });
}
