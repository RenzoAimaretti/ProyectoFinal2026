import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/common/user_message.dart';
import 'package:mobile/app/reports/daily_report_form_view.dart';
import 'package:mobile/app/reports/daily_report_form_view_model.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/core/utils/decimal_parser.dart';
import 'package:mobile/data/services/system_clock.dart';
import 'package:mobile/domain/models/catalogs.dart';
import 'package:mobile/domain/models/daily_report.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/task.dart';
import 'package:mobile/domain/usecases/add_photo_usecase.dart';
import 'package:mobile/domain/usecases/create_daily_report_usecase.dart';
import 'package:mobile/domain/validation/recipe_requirement.dart';
import 'package:mobile/presentation/components/buttons/primary_button.dart';
import 'package:mobile/presentation/components/inputs/custom_text_field.dart';
import 'package:mobile/presentation/components/steppers/wizard_stepper.dart';

import '../../domain/usecases/fakes.dart';
import '../common/save_gate.dart';

Widget _buildTestable(DailyReportFormViewModel vm, Task task) {
  return MaterialApp(
    theme: AppTheme.lightTheme,
    home: DailyReportFormView(
      viewModel: vm,
      task: task,
      companyId: 'comp-1',
      operatorId: 'op-1',
    ),
  );
}

/// Keeps the items of the last created report, which the shared fake drops.
/// Its save can also fail or wait, through [gate].
class _RecordingDailyReportRepository extends FakeDailyReportRepository {
  List<DailyReportItem>? lastItems;
  final gate = SaveGate();

  @override
  Future<String> create(
    DailyReport report,
    List<DailyReportItem> items,
  ) async {
    await gate.pass();
    lastItems = items;
    return super.create(report, items);
  }
}

Finder _numberField(String label) => find.descendant(
      of: find.widgetWithText(CustomTextField, label),
      matching: find.byType(TextField),
    );

void main() {
  late _RecordingDailyReportRepository reportRepo;
  late FakeRecipeReader recipeReader;
  late FakeTaskReader taskReader;
  late FakeInputReader inputReader;
  late FakeLotReader lotReader;
  late FakeLaborTypeReader laborTypeReader;
  late FakePhotoRepository photoRepo;
  late FakePhotoStorageRepository photoStorage;
  late DailyReportFormViewModel viewModel;

  final task = Task(
    id: 'task-1',
    lotId: 'l-1',
    laborTypeId: 'labor-1',
    status: TaskStatus.pending,
  );

  setUp(() {
    reportRepo = _RecordingDailyReportRepository();
    recipeReader = FakeRecipeReader();
    taskReader = FakeTaskReader();
    inputReader = FakeInputReader();
    lotReader = FakeLotReader();
    laborTypeReader = FakeLaborTypeReader();
    photoRepo = FakePhotoRepository();
    photoStorage = FakePhotoStorageRepository();
    final createUseCase = CreateDailyReportUseCase(
      reportRepo,
      recipeReader,
      taskReader,
      const SystemClock(),
    );
    final addPhotoUseCase = AddPhotoUseCase(photoRepo, photoStorage);
    final photoPicker = FakePhotoPickerService();
    // The task's lot has a recipe unless a test says otherwise (R009).
    recipeReader.seedRecipe(
      Recipe(
        id: 'recipe-default',
        lotId: 'l-1',
        date: DateTime(2026),
        status: 'ACTIVE',
        createdAt: DateTime(2026),
        updatedAt: DateTime(2026),
      ),
    );

    viewModel = DailyReportFormViewModel(
      createUseCase: createUseCase,
      inputReader: inputReader,
      lotReader: lotReader,
      laborTypeReader: laborTypeReader,
      laborTypeCategoryReader: FakeLaborTypeCategoryReader(),
      recipeRequirement: RecipeRequirement(recipeReader),
      addPhotoUseCase: addPhotoUseCase,
      photoPickerService: photoPicker,
    );
  });

  group('CUU05 — DailyReportFormView', () {
    testWidgets('renderiza el wizard con el encabezado de tarea',
        (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel, task));
      await tester.pumpAndSettle();

      expect(find.text('Parte Diario'), findsOneWidget);
      // "Jornada" aparece como label del stepper y como título de la sección 1.
      expect(find.text('Jornada'), findsNWidgets(2));
      expect(find.text('Insumos'), findsOneWidget);
      expect(find.text('Fotos y resumen'), findsOneWidget);
      // Encabezado resumen de la tarea (solo lectura).
      expect(find.text('Tarea'), findsOneWidget);
      expect(find.text('Lote'), findsOneWidget);
      expect(find.text('Labor'), findsOneWidget);
    });

    testWidgets('Siguiente habilitado por defecto (fecha hoy válida)',
        (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel, task));
      await tester.pumpAndSettle();

      final nextButton = tester.widget<PrimaryButton>(
        find.widgetWithText(PrimaryButton, 'Siguiente'),
      );
      expect(nextButton.onPressed, isNotNull);
    });

    testWidgets('bloquea fechas futuras (C1)', (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel, task));
      await tester.pumpAndSettle();

      final tomorrow = DateTime.now().add(const Duration(days: 1));
      final dd = tomorrow.day.toString().padLeft(2, '0');
      final mm = tomorrow.month.toString().padLeft(2, '0');
      final futureDate = '$dd/$mm/${tomorrow.year}';

      await tester.enterText(find.byType(TextField).first, futureDate);
      await tester.pumpAndSettle();

      expect(find.text('No se permiten fechas futuras'), findsOneWidget);
    });
  });

  group('H13 — leaving the form', () {
    Future<void> openForm(WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => DailyReportFormView(
                      viewModel: viewModel,
                      task: task,
                      companyId: 'comp-1',
                      operatorId: 'op-1',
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
    }

    testWidgets('an untouched form closes without asking', (tester) async {
      await openForm(tester);

      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('Parte Diario'), findsNothing);
    });

    testWidgets('typed hectares make back ask before discarding',
        (tester) async {
      await openForm(tester);

      // Fields of step 1, in order: Fecha, Hectáreas, Horas.
      await tester.enterText(find.byType(TextField).at(1), '12.5');
      await tester.pumpAndSettle();
      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.text('¿Descartar los datos cargados?'), findsOneWidget);
      expect(find.text('Parte Diario'), findsOneWidget);

      await tester.tap(find.text('Seguir editando'));
      await tester.pumpAndSettle();
      expect(find.text('12.5'), findsOneWidget);
    });

    testWidgets('a changed date also counts as unsaved data', (tester) async {
      await openForm(tester);

      await tester.enterText(find.byType(TextField).first, '01/01/2026');
      await tester.pumpAndSettle();
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();

      expect(find.text('¿Descartar los datos cargados?'), findsOneWidget);
    });
  });

  group('H23 — the wizard validates when the operator acts', () {
    Input glifosato() => Input(
          id: 'inp-1',
          name: 'Glifosato',
          unit: 'L',
          active: true,
          createdAt: DateTime(2026),
          updatedAt: DateTime(2026),
          version: 1,
          deleted: false,
        );

    Future<void> fillStep1(WidgetTester tester) async {
      await tester.enterText(find.byType(TextField).at(1), '12');
      await tester.enterText(find.byType(TextField).at(2), '8');
      await tester.pump();
      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();
    }

    int currentStep(WidgetTester tester) =>
        tester.widget<WizardStepper>(find.byType(WizardStepper)).currentStep;

    testWidgets('step 2 does not continue with zero inputs and says why',
        (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel, task));
      await tester.pumpAndSettle();
      await fillStep1(tester);
      expect(currentStep(tester), 1);

      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();

      expect(
        find.text('El parte debe tener al menos un insumo consumido'),
        findsOneWidget,
      );
      expect(currentStep(tester), 1);
    });

    testWidgets('step 2 does not continue with a zero quantity',
        (tester) async {
      inputReader.seed(glifosato());
      await tester.pumpWidget(_buildTestable(viewModel, task));
      await tester.pumpAndSettle();
      await fillStep1(tester);

      await tester.tap(find.text('Agregar insumo'));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(DropdownButtonFormField<String>).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Glifosato').last);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).last, '0');
      await tester.pump();
      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();

      expect(
        find.text('Las cantidades de los insumos deben ser mayores a 0'),
        findsOneWidget,
      );
      expect(currentStep(tester), 1);
    });

    testWidgets('step 2 continues once there is a valid input',
        (tester) async {
      inputReader.seed(glifosato());
      await tester.pumpWidget(_buildTestable(viewModel, task));
      await tester.pumpAndSettle();
      await fillStep1(tester);

      await tester.tap(find.text('Agregar insumo'));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(DropdownButtonFormField<String>).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Glifosato').last);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).last, '3,5');
      await tester.pump();
      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();

      expect(currentStep(tester), 2);
    });

    testWidgets('R009: a lot without a recipe blocks the load when it starts',
        (tester) async {
      const noRecipeTask = Task(
        id: 'task-2',
        lotId: 'l-sin-receta',
        laborTypeId: 'labor-1',
        status: TaskStatus.pending,
        lotName: 'Lote N°1',
      );

      await tester.pumpWidget(_buildTestable(viewModel, noRecipeTask));
      await tester.pumpAndSettle();

      expect(
        find.text('Lote N°1 no tiene una receta agronómica asociada'),
        findsOneWidget,
      );
      final nextButton = tester.widget<PrimaryButton>(
        find.widgetWithText(PrimaryButton, 'Siguiente'),
      );
      expect(nextButton.onPressed, isNull);
      // The day's fields are not offered: the load cannot start.
      expect(find.widgetWithText(CustomTextField, 'Hectáreas'), findsNothing);
    });
  });

  group('H15/H16 — same look as the other forms, es-AR numbers', () {
    testWidgets('the date starts as today, editable', (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel, task));
      await tester.pumpAndSettle();

      final now = DateTime.now();
      final today = '${now.day.toString().padLeft(2, '0')}/'
          '${now.month.toString().padLeft(2, '0')}/${now.year}';
      final dateField = tester.widget<TextField>(find.byType(TextField).first);
      expect(dateField.controller!.text, today);
      expect(dateField.readOnly, isFalse);
    });

    testWidgets('Hectáreas comes before Horas and both carry an icon',
        (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel, task));
      await tester.pumpAndSettle();

      final hectares = find.widgetWithText(CustomTextField, 'Hectáreas');
      final hours = find.widgetWithText(CustomTextField, 'Horas');
      expect(tester.getTopLeft(hectares).dx,
          lessThan(tester.getTopLeft(hours).dx));
      expect(tester.widget<CustomTextField>(hectares).prefixIcon,
          Icons.landscape);
      expect(tester.widget<CustomTextField>(hours).prefixIcon,
          Icons.timer_outlined);
    });

    testWidgets('the hectares hint uses a decimal comma', (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel, task));
      await tester.pumpAndSettle();

      expect(
        tester
            .widget<CustomTextField>(
                find.widgetWithText(CustomTextField, 'Hectáreas'))
            .hint,
        '0,0',
      );
    });

    testWidgets('the summary shows hectares and hours with a comma',
        (tester) async {
      inputReader.seed(Input(
        id: 'inp-1',
        name: 'Glifosato',
        unit: 'L',
        active: true,
        createdAt: DateTime(2026),
        updatedAt: DateTime(2026),
        version: 1,
        deleted: false,
      ));
      await tester.pumpWidget(_buildTestable(viewModel, task));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField).at(1), '12,5');
      await tester.enterText(find.byType(TextField).at(2), '7,25');
      await tester.pump();
      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Agregar insumo'));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(DropdownButtonFormField<String>).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Glifosato').last);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).last, '3');
      await tester.pump();
      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();

      expect(find.text('12,5 ha'), findsOneWidget);
      expect(find.text('7,25 hs'), findsOneWidget);
    });
  });

  group('H57 — happy-path save', () {
    testWidgets('valid data is saved through the use case and the form closes',
        (tester) async {
      taskReader.seed(task);
      recipeReader.seedRecipe(
        Recipe(
          id: 'recipe-1',
          lotId: 'l-1',
          date: DateTime(2026),
          status: 'ACTIVE',
          createdAt: DateTime(2026),
          updatedAt: DateTime(2026),
        ),
      );
      inputReader.seed(
        Input(
          id: 'inp-1',
          name: 'Glifosato',
          unit: 'L',
          active: true,
          createdAt: DateTime(2026),
          updatedAt: DateTime(2026),
          version: 1,
          deleted: false,
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => DailyReportFormView(
                      viewModel: viewModel,
                      task: task,
                      companyId: 'comp-1',
                      operatorId: 'op-1',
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

      // Step 1 — Jornada: Fecha (today), Hectáreas, Horas.
      await tester.enterText(find.byType(TextField).at(1), '12,5');
      await tester.enterText(find.byType(TextField).at(2), '8');
      await tester.pump();
      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();

      // Step 2 — Insumos: one line with Glifosato, 3,5 L.
      await tester.tap(find.text('Agregar insumo'));
      await tester.pumpAndSettle();
      // The line's first dropdown is "Insumo", the second one "Unidad".
      await tester.tap(find.byType(DropdownButtonFormField<String>).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Glifosato').last);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).last, '3,5');
      await tester.pump();
      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();

      // Step 3 — Fotos y resumen: save.
      await tester.tap(find.text('Guardar'));
      await tester.pumpAndSettle();

      final report = reportRepo.reports.single;
      final today = DateTime.now();
      expect(report.operatorId, 'op-1');
      expect(report.companyId, 'comp-1');
      expect(report.taskId, 'task-1');
      expect(report.lotId, 'l-1');
      expect(report.laborTypeId, 'labor-1');
      expect(report.date, DateTime(today.year, today.month, today.day));
      expect(report.hectares, 12.5);
      expect(report.hours, 8);
      expect(report.status, DailyReportStatus.pendingApproval);
      final items = reportRepo.lastItems!;
      expect(items, hasLength(1));
      expect(items.single.inputId, 'inp-1');
      expect(items.single.quantity, 3.5);
      expect(items.single.unit, 'L');

      expect(find.text('Parte Diario'), findsNothing);
      expect(find.text('Abrir'), findsOneWidget);
    });
  });

  group('H44/H51 — saving fails or takes a while', () {
    /// Opens the wizard with a valid report filled in, on the last step.
    Future<void> openFilledForm(WidgetTester tester) async {
      taskReader.seed(task);
      recipeReader.seedRecipe(
        Recipe(
          id: 'recipe-1',
          lotId: 'l-1',
          date: DateTime(2026),
          status: 'ACTIVE',
          createdAt: DateTime(2026),
          updatedAt: DateTime(2026),
        ),
      );
      inputReader.seed(
        Input(
          id: 'inp-1',
          name: 'Glifosato',
          unit: 'L',
          active: true,
          createdAt: DateTime(2026),
          updatedAt: DateTime(2026),
          version: 1,
          deleted: false,
        ),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => DailyReportFormView(
                      viewModel: viewModel,
                      task: task,
                      companyId: 'comp-1',
                      operatorId: 'op-1',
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

      await tester.enterText(find.byType(TextField).at(1), '12');
      await tester.enterText(find.byType(TextField).at(2), '8');
      await tester.pump();
      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Agregar insumo'));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(DropdownButtonFormField<String>).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Glifosato').last);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).last, '3');
      await tester.pump();
      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();
    }

    testWidgets('a raw storage error shows the generic message, no path',
        (tester) async {
      reportRepo.gate.error = rawStorageError;
      await openFilledForm(tester);

      await tester.tap(find.text('Guardar'));
      await tester.pumpAndSettle();

      expect(find.text(genericErrorMessage), findsOneWidget);
      expect(find.textContaining(rawStoragePath), findsNothing);
      expect(find.text('Parte Diario'), findsOneWidget);
    });

    testWidgets('back is blocked while saving and the save completes',
        (tester) async {
      await openFilledForm(tester);
      reportRepo.gate.hold();

      await tester.tap(find.text('Guardar'));
      await tester.pump();
      await tester.pageBack();
      await tester.pump(const Duration(milliseconds: 500));

      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('Parte Diario'), findsOneWidget);

      reportRepo.gate.release();
      await tester.pumpAndSettle();

      expect(reportRepo.reports, hasLength(1));
      expect(find.text('Parte Diario'), findsNothing);
      expect(find.text('Abrir'), findsOneWidget);
    });
  });

  group('H78 — decimal comma', () {
    testWidgets('hectares with a dot say to use the comma', (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel, task));
      await tester.pumpAndSettle();

      await tester.enterText(_numberField('Hectáreas'), '12.5');
      await tester.enterText(_numberField('Horas'), '3');
      await tester.pump();
      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();

      expect(find.text(decimalCommaMessage), findsOneWidget);
      expect(find.text('Agregar insumo'), findsNothing);
    });

    testWidgets('an input quantity with a dot says to use the comma',
        (tester) async {
      inputReader.seed(Input(
        id: 'inp-1',
        name: 'Glifosato',
        unit: 'L',
        active: true,
        createdAt: DateTime(2026),
        updatedAt: DateTime(2026),
        version: 1,
        deleted: false,
      ));
      await tester.pumpWidget(_buildTestable(viewModel, task));
      await tester.pumpAndSettle();
      await tester.enterText(_numberField('Hectáreas'), '12,5');
      await tester.enterText(_numberField('Horas'), '3');
      await tester.pump();
      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Agregar insumo'));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(DropdownButtonFormField<String>).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Glifosato').last);
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField).last, '1.5');
      await tester.pump();
      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();

      expect(find.text(decimalCommaMessage), findsOneWidget);
    });
  });

  group('H84 — small screen', () {
    Future<void> pumpSmall(WidgetTester tester, {required bool keyboard}) async {
      tester.view.physicalSize = const Size(360, 640);
      tester.view.devicePixelRatio = 1;
      if (keyboard) {
        tester.view.viewInsets = const FakeViewPadding(bottom: 300);
      }
      tester.platformDispatcher.textScaleFactorTestValue = 1.3;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.pumpWidget(_buildTestable(viewModel, task));
      await tester.pumpAndSettle();
    }

    testWidgets('the focused number field is fully visible with the keyboard '
        'open', (tester) async {
      await pumpSmall(tester, keyboard: false);
      expect(find.text('Tarea'), findsOneWidget);

      await tester.showKeyboard(_numberField('Hectáreas'));
      tester.view.viewInsets = const FakeViewPadding(bottom: 300);
      await tester.pumpAndSettle();

      // The task summary steps aside, the step indicator stays.
      expect(find.text('Tarea'), findsNothing);
      final field = tester.getRect(_numberField('Hectáreas'));
      final stepper = tester.getRect(find.byType(WizardStepper));
      expect(field.top, greaterThanOrEqualTo(stepper.bottom));
      expect(field.bottom, lessThanOrEqualTo(640 - 300));

      // Hiding it must not drop the focus or what is typed.
      tester.testTextInput.enterText('12,5');
      await tester.pumpAndSettle();
      expect(find.text('12,5'), findsOneWidget);

      tester.view.viewInsets = FakeViewPadding.zero;
      await tester.pumpAndSettle();
      expect(find.text('Tarea'), findsOneWidget);
      expect(find.text('12,5'), findsOneWidget);
    });

    testWidgets('on a normal screen the task summary stays with the keyboard '
        'open', (tester) async {
      tester.view.physicalSize = const Size(411, 914);
      tester.view.devicePixelRatio = 1;
      tester.view.viewInsets = const FakeViewPadding(bottom: 300);
      addTearDown(tester.view.reset);
      await tester.pumpWidget(_buildTestable(viewModel, task));
      await tester.pumpAndSettle();

      expect(find.text('Tarea'), findsOneWidget);
    });
  });
}
