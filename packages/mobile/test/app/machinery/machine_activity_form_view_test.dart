import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/common/user_message.dart';
import 'package:mobile/app/machinery/machine_activity_form_view.dart';
import 'package:mobile/app/machinery/machine_activity_form_view_model.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/core/utils/decimal_parser.dart';
import 'package:mobile/data/services/system_clock.dart';
import 'package:mobile/domain/models/catalogs.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/machine_activity.dart';
import 'package:mobile/domain/usecases/register_machine_activity_usecase.dart';
import 'package:mobile/presentation/components/buttons/primary_button.dart';
import 'package:mobile/presentation/components/inputs/custom_text_field.dart';
import 'package:mobile/presentation/components/selectors/activity_type_selector.dart';

import '../../domain/usecases/fakes.dart';
import '../ux_fakes.dart';
import '../common/save_gate.dart';

/// Activity repository whose save can fail or wait, through a [SaveGate].
class _GatedMachineActivityRepository extends FakeMachineActivityRepository {
  final gate = SaveGate();

  @override
  Future<void> create(MachineActivity activity) async {
    await gate.pass();
    await super.create(activity);
  }
}

Widget _buildTestable(MachineActivityFormViewModel vm) {
  return MaterialApp(
    theme: AppTheme.lightTheme,
    home: MachineActivityFormView(viewModel: vm),
  );
}

Finder _numberField(String label) => find.descendant(
      of: find.widgetWithText(CustomTextField, label),
      matching: find.byType(TextField),
    );

void main() {
  late _GatedMachineActivityRepository activityRepo;
  late FakeMachineReader machineReader;
  late FakeCompanyReader companyReader;
  late MachineActivityFormViewModel viewModel;

  setUp(() {
    activityRepo = _GatedMachineActivityRepository();
    machineReader = FakeMachineReader();
    companyReader = FakeCompanyReader();
    final registerUseCase =
        RegisterMachineActivityUseCase(activityRepo, const SystemClock());
    viewModel = MachineActivityFormViewModel(
      registerUseCase: registerUseCase,
      operatorId: 'op-1',
      machineReader: machineReader,
      companyReader: companyReader,
    );
  });

  group('CUU08 — MachineActivityFormView', () {
    testWidgets('renderiza los componentes principales', (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      expect(find.text('Actividad de Maquinaria'), findsOneWidget);
      expect(find.text('Máquina'), findsAtLeastNWidgets(1));
      expect(find.byType(ActivityTypeSelector), findsOneWidget);
      expect(find.byType(PrimaryButton), findsOneWidget);
      expect(find.text('Guardar actividad'), findsOneWidget);
    });

    testWidgets('sin máquina seleccionada muestra error al guardar',
        (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      await tester.ensureVisible(find.byType(PrimaryButton));
      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();

      expect(find.text('Seleccioná la máquina.'), findsOneWidget);
    });

    testWidgets('muestra campos dinámicos de tipo seleccionado',
        (tester) async {
      machineReader.seed(Machine(
        id: 'm-1',
        companyId: 'c-1',
        name: 'Tractor New Holland',
        status: MachineStatus.ACTIVE,
        createdAt: DateTime(2026, 1, 1),
        updatedAt: DateTime(2026, 1, 1),
        version: 1,
        deleted: false,
      ));

      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      // Inicialmente muestra texto de selección de tipo.
      expect(
        find.text('Seleccioná un tipo de actividad para ver los campos.'),
        findsOneWidget,
      );

      // Tocar el botón de tipo "Combustible".
      await tester.tap(find.text('Combustible'));
      await tester.pumpAndSettle();

      // Debe mostrar los campos de combustible. La firma (R019) es la global;
      // sin firma en el dashboard, el form dice dónde elegirla (H24).
      expect(find.text('Litros'), findsOneWidget);
      expect(
        find.textContaining('Elegí una firma en la pantalla principal'),
        findsOneWidget,
      );
    });

    testWidgets('ya no ofrece uso en campo: ese uso se carga sobre una tarea',
        (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      // El uso en campo vive en MachineUsageFormView (ligado a tarea).
      expect(find.text('Uso en campo'), findsNothing);
      expect(find.text('Combustible'), findsOneWidget);
      expect(find.text('Mantenimiento'), findsOneWidget);
      expect(find.text('Reparación'), findsOneWidget);
    });

    testWidgets('H43: a cost typed with a decimal comma is saved as a decimal',
        (tester) async {
      machineReader.seed(Machine(
        id: 'm-1',
        companyId: 'c-1',
        name: 'Tractor New Holland',
        status: MachineStatus.ACTIVE,
        createdAt: DateTime(2026, 1, 1),
        updatedAt: DateTime(2026, 1, 1),
        version: 1,
        deleted: false,
      ));
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Seleccionar máquina...'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tractor New Holland').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Mantenimiento'));
      await tester.pumpAndSettle();
      // Fields in order: Fecha, Costo, Descripción, Observaciones.
      await tester.enterText(find.byType(TextField).at(0), '01/03/2026');
      await tester.enterText(find.byType(TextField).at(1), '1500,5');
      await tester.enterText(find.byType(TextField).at(2), 'Cambio de filtro');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(PrimaryButton));
      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();

      final saved = await activityRepo.watchAll().first;
      expect(saved, hasLength(1));
      expect(saved.single.cost, 1500.5);
    });
  });

  group('H13 — leaving the machine activity form', () {
    Future<void> openForm(WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) =>
                        MachineActivityFormView(viewModel: viewModel),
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

    testWidgets('H15: the date starts as today, editable', (tester) async {
      await openForm(tester);

      final today = DateTime.now();
      final text = '${today.day.toString().padLeft(2, '0')}/'
          '${today.month.toString().padLeft(2, '0')}/${today.year}';
      final dateField = tester.widget<TextField>(find.byType(TextField).first);
      expect(dateField.controller!.text, text);
      expect(dateField.readOnly, isFalse);
    });

    testWidgets('a changed date counts as unsaved data', (tester) async {
      await openForm(tester);

      await tester.enterText(find.byType(TextField).first, '01/01/2026');
      await tester.pumpAndSettle();
      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.text('¿Descartar los datos cargados?'), findsOneWidget);
    });

    testWidgets('an untouched form closes without asking', (tester) async {
      await openForm(tester);

      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('Actividad de Maquinaria'), findsNothing);
    });

    testWidgets('a typed cost makes back ask before discarding',
        (tester) async {
      await openForm(tester);

      await tester.tap(find.text('Mantenimiento'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).at(1), '1500.5');
      await tester.pumpAndSettle();
      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.text('¿Descartar los datos cargados?'), findsOneWidget);
      expect(find.text('Actividad de Maquinaria'), findsOneWidget);

      await tester.tap(find.text('Seguir editando'));
      await tester.pumpAndSettle();
      expect(find.text('1500.5'), findsOneWidget);
    });

    testWidgets('typed observations alone also count as unsaved data',
        (tester) async {
      await openForm(tester);

      // Without a type: Fecha, Observaciones.
      await tester.enterText(find.byType(TextField).at(1), 'Ruido en motor');
      await tester.pumpAndSettle();
      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.text('¿Descartar los datos cargados?'), findsOneWidget);
    });
  });

  group('H57 — happy-path save', () {
    testWidgets('a fuel load is saved through the use case and the form closes',
        (tester) async {
      machineReader.seed(Machine(
        id: 'm-1',
        companyId: 'c-1',
        name: 'Tractor New Holland',
        status: MachineStatus.ACTIVE,
        createdAt: DateTime(2026, 1, 1),
        updatedAt: DateTime(2026, 1, 1),
        version: 1,
        deleted: false,
      ));
      companyReader.seed(Company(
        id: 'c-1',
        name: 'Agro Norte SA',
        cuit: '30-12345678-9',
        active: true,
        createdAt: DateTime(2026, 1, 1),
        updatedAt: DateTime(2026, 1, 1),
        version: 1,
        deleted: false,
      ));
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => MachineActivityFormView(
                      viewModel: viewModel,
                      companyId: 'c-1',
                    ),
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

      // H24: the only dropdown is Máquina; the firm comes from the dashboard.
      final dropdowns = find.byType(DropdownButtonFormField<String>);
      await tester.tap(dropdowns.first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tractor New Holland').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Combustible'));
      await tester.pumpAndSettle();
      // Fields in order: Fecha, Litros, Comprobante, Observaciones.
      await tester.enterText(find.byType(TextField).at(0), '01/03/2026');
      await tester.enterText(find.byType(TextField).at(1), '120,5');
      await tester.enterText(find.byType(TextField).at(2), ' R-001 ');
      await tester.enterText(find.byType(TextField).at(3), 'Tanque lleno');
      await tester.pumpAndSettle();
      expect(dropdowns, findsOneWidget);
      expect(find.text('Agro Norte SA'), findsOneWidget);
      await tester.ensureVisible(find.byType(PrimaryButton));
      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();

      final activity = (await activityRepo.watchAll().first).single;
      expect(activity.machineId, 'm-1');
      expect(activity.type, MachineActivityType.FUEL);
      expect(activity.date, DateTime(2026, 3, 1));
      expect(activity.liters, 120.5);
      expect(activity.receipt, 'R-001');
      expect(activity.companyId, 'c-1');
      expect(activity.operatorId, 'op-1');
      expect(activity.observations, 'Tanque lleno');
      expect(activity.cost, isNull);
      expect(activity.spareParts, isNull);
      expect(activity.usageHours, isNull);
      expect(activity.hectares, isNull);

      expect(find.text('Actividad de Maquinaria'), findsNothing);
      expect(find.text('Abrir'), findsOneWidget);
    });
  });

  group('H44/H51 — saving fails or takes a while', () {
    Future<void> openFilledForm(WidgetTester tester) async {
      machineReader.seed(Machine(
        id: 'm-1',
        companyId: 'c-1',
        name: 'Tractor New Holland',
        status: MachineStatus.ACTIVE,
        createdAt: DateTime(2026, 1, 1),
        updatedAt: DateTime(2026, 1, 1),
        version: 1,
        deleted: false,
      ));
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) =>
                        MachineActivityFormView(viewModel: viewModel),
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

      await tester.tap(find.byType(DropdownButtonFormField<String>).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tractor New Holland').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Mantenimiento'));
      await tester.pumpAndSettle();
      // Fields in order: Fecha, Costo, Descripción del trabajo, Observaciones.
      await tester.enterText(find.byType(TextField).at(0), '01/03/2026');
      await tester.enterText(find.byType(TextField).at(1), '1500');
      await tester.enterText(find.byType(TextField).at(2), 'Cambio de aceite');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(PrimaryButton));
    }

    testWidgets('a raw storage error shows the generic message, no path',
        (tester) async {
      activityRepo.gate.error = rawStorageError;
      await openFilledForm(tester);

      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();

      expect(find.text(genericErrorMessage), findsOneWidget);
      expect(find.textContaining(rawStoragePath), findsNothing);
      expect(find.text('Actividad de Maquinaria'), findsOneWidget);
    });

    testWidgets('back is blocked while saving and the save completes',
        (tester) async {
      await openFilledForm(tester);
      activityRepo.gate.hold();

      await tester.tap(find.byType(PrimaryButton));
      await tester.pump();
      await tester.pageBack();
      await tester.pump(const Duration(milliseconds: 500));

      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('Actividad de Maquinaria'), findsOneWidget);

      activityRepo.gate.release();
      await tester.pumpAndSettle();

      expect(await activityRepo.watchAll().first, hasLength(1));
      expect(find.text('Actividad de Maquinaria'), findsNothing);
      expect(find.text('Abrir'), findsOneWidget);
    });
  });

  group('T41 — global firm and catalog streams', () {
    late CountingMachineReader countingMachines;
    late CountingCompanyReader countingCompanies;
    late MachineActivityFormViewModel countingViewModel;

    setUp(() {
      countingMachines = CountingMachineReader()
        ..seed(
          Machine(
            id: 'm-1',
            companyId: 'c-1',
            name: 'Tractor New Holland',
            status: MachineStatus.ACTIVE,
            createdAt: DateTime(2026, 1, 1),
            updatedAt: DateTime(2026, 1, 1),
            version: 1,
            deleted: false,
          ),
        );
      countingCompanies = CountingCompanyReader()
        ..seed(testCompany('c-1', 'Agro Norte SA'));
      countingViewModel = MachineActivityFormViewModel(
        registerUseCase:
            RegisterMachineActivityUseCase(activityRepo, const SystemClock()),
        operatorId: 'op-1',
        machineReader: countingMachines,
        companyReader: countingCompanies,
      );
    });

    Future<void> pumpForm(WidgetTester tester, {String? companyId}) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: MachineActivityFormView(
            viewModel: countingViewModel,
            companyId: companyId,
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    Future<void> fillFuel(WidgetTester tester) async {
      await tester.tap(find.byType(DropdownButtonFormField<String>).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tractor New Holland').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Combustible'));
      await tester.pumpAndSettle();
      // Fields in order: Fecha, Litros, Comprobante, Observaciones.
      await tester.enterText(find.byType(TextField).at(0), '01/03/2026');
      await tester.enterText(find.byType(TextField).at(1), '40');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(PrimaryButton));
      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();
    }

    testWidgets('H24: fuel uses the global firm without asking for it', (
      tester,
    ) async {
      await pumpForm(tester, companyId: 'c-1');

      await fillFuel(tester);

      expect(find.text('Seleccionar firma...'), findsNothing);
      final activity = (await activityRepo.watchAll().first).single;
      expect(activity.companyId, 'c-1');
    });

    testWidgets('H24: maintenance also stores the global firm', (
      tester,
    ) async {
      await pumpForm(tester, companyId: 'c-1');

      await tester.tap(find.byType(DropdownButtonFormField<String>).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tractor New Holland').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Mantenimiento'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).at(0), '01/03/2026');
      await tester.enterText(find.byType(TextField).at(1), '1500');
      await tester.enterText(find.byType(TextField).at(2), 'Cambio de aceite');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(PrimaryButton));
      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();

      final activity = (await activityRepo.watchAll().first).single;
      expect(activity.companyId, 'c-1');
    });

    testWidgets('H24: without a global firm fuel says where to choose it', (
      tester,
    ) async {
      await pumpForm(tester);

      await fillFuel(tester);

      expect(
        find.text(
          'Elegí una firma en la pantalla principal para cargar combustible.',
        ),
        findsWidgets,
      );
      expect(await activityRepo.watchAll().first, isEmpty);
    });

    testWidgets('H52: rebuilding the form does not reopen catalog streams', (
      tester,
    ) async {
      await pumpForm(tester, companyId: 'c-1');

      await tester.tap(find.text('Combustible'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Mantenimiento'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Combustible'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).at(1), '12');
      await tester.pumpAndSettle();

      expect(countingMachines.allCalls + countingMachines.byCompanyCalls, 1);
      expect(countingCompanies.allCalls, lessThanOrEqualTo(1));
    });

    testWidgets('H81: with a firm selected the machine list only offers that '
        'firm\'s machines', (tester) async {
      countingMachines.seed(
        Machine(
          id: 'm-2',
          companyId: 'c-2',
          name: 'Tractor Pauny 280',
          status: MachineStatus.ACTIVE,
          createdAt: DateTime(2026, 1, 1),
          updatedAt: DateTime(2026, 1, 1),
          version: 1,
          deleted: false,
        ),
      );
      await pumpForm(tester, companyId: 'c-2');

      await tester.tap(find.byType(DropdownButtonFormField<String>).first);
      await tester.pumpAndSettle();

      expect(find.text('Tractor Pauny 280'), findsWidgets);
      expect(find.text('Tractor New Holland'), findsNothing);
    });
  });

  group('H78 — decimal comma', () {
    testWidgets('a number with a dot in the shown fields says to use the '
        'comma', (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Combustible'));
      await tester.pumpAndSettle();

      await tester.enterText(_numberField('Litros'), '12.5');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(PrimaryButton));
      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();

      expect(find.text(decimalCommaMessage), findsOneWidget);
      expect(await activityRepo.watchAll().first, isEmpty);
    });

    testWidgets('a dot left in a field of another type is not reported',
        (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Combustible'));
      await tester.pumpAndSettle();
      await tester.enterText(_numberField('Litros'), '12.5');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Mantenimiento'));
      await tester.pumpAndSettle();

      await tester.ensureVisible(find.byType(PrimaryButton));
      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();

      expect(find.text(decimalCommaMessage), findsNothing);
      expect(find.text('Seleccioná la máquina.'), findsOneWidget);
    });
  });
}
