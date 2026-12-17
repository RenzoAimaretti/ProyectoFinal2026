import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/common/date_text.dart';
import 'package:mobile/app/common/user_message.dart';
import 'package:mobile/app/receptions/reception_form_view.dart';
import 'package:mobile/app/receptions/reception_form_view_model.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/core/utils/decimal_parser.dart';
import 'package:mobile/data/services/system_clock.dart';
import 'package:mobile/domain/models/catalogs.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/reception.dart';
import 'package:mobile/domain/usecases/add_photo_usecase.dart';
import 'package:mobile/domain/usecases/create_reception_usecase.dart';
import 'package:mobile/presentation/components/buttons/primary_button.dart';
import 'package:mobile/presentation/components/inputs/custom_dropdown.dart';
import 'package:mobile/presentation/components/inputs/date_field.dart';

import '../../domain/usecases/fakes.dart';
import '../common/save_gate.dart';

/// Keeps the items of the last created reception (the shared fake drops them).
/// Its save can also fail or wait, through [gate].
class _RecordingReceptionRepository extends FakeReceptionRepository {
  List<ReceptionItem> lastItems = const [];
  final gate = SaveGate();

  @override
  Future<String> create(
    Reception reception,
    List<ReceptionItem> items,
  ) async {
    await gate.pass();
    lastItems = items;
    return super.create(reception, items);
  }
}

Widget _buildTestable(ReceptionFormViewModel vm) {
  return MaterialApp(
    theme: AppTheme.lightTheme,
    home: ReceptionFormView(viewModel: vm),
  );
}

void main() {
  late _RecordingReceptionRepository receptionRepo;
  late FakeClientReader clientReader;
  late FakeInputReader inputReader;
  late FakePhotoRepository photoRepo;
  late FakePhotoStorageRepository photoStorage;
  late ReceptionFormViewModel viewModel;

  setUp(() {
    receptionRepo = _RecordingReceptionRepository();
    clientReader = FakeClientReader();
    inputReader = FakeInputReader();
    photoRepo = FakePhotoRepository();
    photoStorage = FakePhotoStorageRepository();
    final createUseCase = CreateReceptionUseCase(receptionRepo, const SystemClock());
    final addPhotoUseCase = AddPhotoUseCase(photoRepo, photoStorage);
    final photoPicker = FakePhotoPickerService();

    viewModel = ReceptionFormViewModel(
      createUseCase: createUseCase,
      operatorId: 'op-1',
      clientReader: clientReader,
      inputReader: inputReader,
      addPhotoUseCase: addPhotoUseCase,
      photoPickerService: photoPicker,
    );
  });

  group('CUU06 — ReceptionFormView', () {
    testWidgets('renderiza los componentes principales', (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      expect(find.text('Recepción de Insumos'), findsOneWidget);
      expect(find.text('Cliente'), findsAtLeastNWidgets(1));
      expect(find.text('Insumos recibidos'), findsOneWidget);
      expect(find.byType(PrimaryButton), findsOneWidget);
      expect(find.text('Guardar recepción'), findsOneWidget);
    });

    testWidgets('H15: the client field carries an icon', (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      expect(
        tester
            .widget<CustomDropdown<String>>(
                find.widgetWithText(CustomDropdown<String>, 'Cliente'))
            .prefixIcon,
        Icons.storefront_outlined,
      );
    });

    testWidgets('sin cliente seleccionado muestra error al guardar',
        (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      await tester.ensureVisible(find.byType(PrimaryButton));
      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();

      expect(
        find.text('Seleccioná el cliente que entrega los insumos'),
        findsOneWidget,
      );
    });

    testWidgets(
        'R008: grilla de fotos muestra contador 0/5 y refleja 5 fotos al límite',
        (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      // Contador inicial 0/5.
      expect(find.text('0/5'), findsOneWidget);

      // Seteamos 5 fotos (máximo según R008).
      viewModel.setPickedPhotos([
        '/tmp/remito_1.jpg',
        '/tmp/remito_2.jpg',
        '/tmp/remito_3.jpg',
        '/tmp/remito_4.jpg',
        '/tmp/remito_5.jpg',
      ]);
      await tester.pumpAndSettle();

      // Contador ahora refleja 5/5.
      expect(find.text('5/5'), findsOneWidget);
    });

    testWidgets(
        'happy path: con cliente seleccionado permite guardar la recepción',
        (tester) async {
      clientReader.seed(Client(
        id: 'client-1',
        name: 'Agropecuaria Sur',
        active: true,
        createdAt: DateTime(2026, 1, 1),
        updatedAt: DateTime(2026, 1, 1),
        version: 1,
        deleted: false,
      ));

      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      // Seleccionar cliente del dropdown.
      await tester.tap(find.text('Seleccionar cliente...'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Agropecuaria Sur').last);
      await tester.pumpAndSettle();

      // Guardar recepción.
      await tester.ensureVisible(find.byType(PrimaryButton));
      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();

      // Verifica que se haya guardado en el repositorio.
      final pending = await receptionRepo.watchPending().first;
      expect(pending, hasLength(1));
      expect(pending.first.clientId, 'client-1');
    });

    testWidgets('H43: a quantity typed with a decimal comma is saved',
        (tester) async {
      clientReader.seed(Client(
        id: 'client-1',
        name: 'Agropecuaria Sur',
        active: true,
        createdAt: DateTime(2026, 1, 1),
        updatedAt: DateTime(2026, 1, 1),
        version: 1,
        deleted: false,
      ));
      inputReader.seed(Input(
        id: 'input-1',
        name: 'Glifosato',
        unit: 'L',
        active: true,
        createdAt: DateTime(2026, 1, 1),
        updatedAt: DateTime(2026, 1, 1),
        version: 1,
        deleted: false,
      ));
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Seleccionar cliente...'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Agropecuaria Sur').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Agregar insumo'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Seleccionar insumo...'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Glifosato').last);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).last, '12,5');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(PrimaryButton));
      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();

      expect(
        find.text('Las cantidades de los insumos deben ser mayores a 0'),
        findsNothing,
      );
      expect(receptionRepo.lastItems.single.quantity, 12.5);
    });
  });

  group('H13 — leaving the reception form', () {
    Future<void> openForm(WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => ReceptionFormView(viewModel: viewModel),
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
      expect(find.text('Recepción de Insumos'), findsNothing);
    });

    testWidgets('a typed quantity makes back ask before discarding',
        (tester) async {
      await openForm(tester);

      await tester.tap(find.text('Agregar insumo'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).last, '12.5');
      await tester.pumpAndSettle();
      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.text('¿Descartar los datos cargados?'), findsOneWidget);
      expect(find.text('Recepción de Insumos'), findsOneWidget);

      await tester.tap(find.text('Seguir editando'));
      await tester.pumpAndSettle();
      expect(find.text('12.5'), findsOneWidget);
    });

    testWidgets('picked photos also count as unsaved data', (tester) async {
      await openForm(tester);

      viewModel.setPickedPhotos(['/tmp/remito_1.jpg']);
      await tester.pumpAndSettle();
      await tester.pageBack();
      await tester.pumpAndSettle();

      expect(find.text('¿Descartar los datos cargados?'), findsOneWidget);
    });
  });

  group('H57 — happy-path save', () {
    testWidgets('valid data is saved through the use case and the form closes',
        (tester) async {
      clientReader.seed(Client(
        id: 'client-1',
        name: 'Agropecuaria Sur',
        active: true,
        createdAt: DateTime(2026, 1, 1),
        updatedAt: DateTime(2026, 1, 1),
        version: 1,
        deleted: false,
      ));
      inputReader.seed(Input(
        id: 'input-1',
        name: 'Glifosato',
        unit: 'L',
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
                    builder: (_) => ReceptionFormView(viewModel: viewModel),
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

      // Dropdowns in order: Cliente, then each line's Insumo and Unidad.
      final dropdowns = find.byType(DropdownButtonFormField<String>);
      await tester.tap(dropdowns.first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Agropecuaria Sur').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Agregar insumo'));
      await tester.pumpAndSettle();
      await tester.tap(dropdowns.at(1));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Glifosato').last);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).last, '40');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(PrimaryButton));
      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();

      final reception = (await receptionRepo.watchAll().first).single;
      expect(reception.operatorId, 'op-1');
      expect(reception.clientId, 'client-1');
      expect(reception.status, ReceptionStatus.PENDING_VALIDATION);
      // The date field starts as today (H78).
      final now = DateTime.now();
      expect(reception.date, DateTime(now.year, now.month, now.day));
      final item = receptionRepo.lastItems.single;
      expect(item.inputId, 'input-1');
      expect(item.quantity, 40);
      expect(item.unit, 'L');

      expect(find.text('Recepción de Insumos'), findsNothing);
      expect(find.text('Abrir'), findsOneWidget);
    });
  });

  group('H78 — reception date', () {
    Future<void> pickClient(WidgetTester tester) async {
      clientReader.seed(Client(
        id: 'client-1',
        name: 'Agropecuaria Sur',
        active: true,
        createdAt: DateTime(2026, 1, 1),
        updatedAt: DateTime(2026, 1, 1),
        version: 1,
        deleted: false,
      ));
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Seleccionar cliente...'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Agropecuaria Sur').last);
      await tester.pumpAndSettle();
    }

    Future<void> save(WidgetTester tester) async {
      await tester.ensureVisible(find.byType(PrimaryButton));
      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();
    }

    testWidgets('the date starts as today and the chosen day is saved',
        (tester) async {
      await pickClient(tester);
      expect(find.text(formatDateText(DateTime.now())), findsOneWidget);

      await tester.enterText(find.byType(TextField).first, '10/06/2026');
      await tester.pumpAndSettle();
      await save(tester);

      final reception = (await receptionRepo.watchAll().first).single;
      expect(reception.date, DateTime(2026, 6, 10));
    });

    testWidgets('an invalid date is not saved and says why', (tester) async {
      await pickClient(tester);

      await tester.enterText(find.byType(TextField).first, '31/02/2026');
      await tester.pumpAndSettle();
      await save(tester);

      expect(find.text(fechaInvalidaMensaje), findsOneWidget);
      expect(await receptionRepo.watchAll().first, isEmpty);
    });
  });

  group('H44/H51 — saving fails or takes a while', () {
    Future<void> openFilledForm(WidgetTester tester) async {
      clientReader.seed(Client(
        id: 'client-1',
        name: 'Agropecuaria Sur',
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
                    builder: (_) => ReceptionFormView(viewModel: viewModel),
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
      await tester.tap(find.text('Agropecuaria Sur').last);
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(PrimaryButton));
    }

    testWidgets('a raw storage error shows the generic message, no path',
        (tester) async {
      receptionRepo.gate.error = rawStorageError;
      await openFilledForm(tester);

      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();

      expect(find.text(genericErrorMessage), findsOneWidget);
      expect(find.textContaining(rawStoragePath), findsNothing);
      expect(find.text('Recepción de Insumos'), findsOneWidget);
    });

    testWidgets('back is blocked while saving and the save completes',
        (tester) async {
      await openFilledForm(tester);
      receptionRepo.gate.hold();

      await tester.tap(find.byType(PrimaryButton));
      await tester.pump();
      await tester.pageBack();
      await tester.pump(const Duration(milliseconds: 500));

      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('Recepción de Insumos'), findsOneWidget);

      receptionRepo.gate.release();
      await tester.pumpAndSettle();

      expect(await receptionRepo.watchAll().first, hasLength(1));
      expect(find.text('Recepción de Insumos'), findsNothing);
      expect(find.text('Abrir'), findsOneWidget);
    });
  });

  group('H78 — decimal comma', () {
    testWidgets('a quantity with a dot says to use the comma', (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Agregar insumo'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField).last, '12.5');
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(PrimaryButton));
      await tester.tap(find.byType(PrimaryButton));
      await tester.pumpAndSettle();

      expect(find.text(decimalCommaMessage), findsOneWidget);
      expect(await receptionRepo.watchAll().first, isEmpty);
    });
  });
}
