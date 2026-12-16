import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/receptions/receptions_view.dart';
import 'package:mobile/app/receptions/receptions_view_model.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/reception.dart';
import 'package:mobile/domain/usecases/list_receptions_usecase.dart';
import 'package:mobile/presentation/components/cards/list_item_tile.dart';

import '../../domain/usecases/fakes.dart';

Widget _buildTestable(
  ReceptionsViewModel vm, {
  Stream<Set<String>>? rejectedIds,
}) {
  return MaterialApp(
    theme: AppTheme.lightTheme,
    home: Scaffold(
      body: ReceptionsView(viewModel: vm, rejectedIds: rejectedIds),
    ),
  );
}

void main() {
  late FakeReceptionRepository receptionRepo;
  late ReceptionsViewModel viewModel;

  setUp(() {
    receptionRepo = FakeReceptionRepository();
    viewModel = ReceptionsViewModel(ListReceptionsUseCase(receptionRepo));
  });

  group('CUU06 — ReceptionsView (solo lectura)', () {
    testWidgets('lista las recepciones con nombre de cliente y estado',
        (tester) async {
      await receptionRepo.create(
        Reception(
          clientId: 'client-1',
          date: DateTime(2026, 6, 15),
          status: ReceptionStatus.PENDING_VALIDATION,
        ),
        [],
      );

      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      expect(find.text('Cliente client-1'), findsOneWidget);
      expect(find.byType(ListItemTile), findsOneWidget);
      // Solo lectura: no existe el botón "Validar".
      expect(find.text('Validar'), findsNothing);
    });

    testWidgets('sin recepciones muestra el estado vacío', (tester) async {
      await tester.pumpWidget(_buildTestable(viewModel));
      await tester.pumpAndSettle();

      expect(find.text('Aún no hay recepciones'), findsOneWidget);
    });
  
    testWidgets('H59: a reception the server rejected is marked', (
      tester,
    ) async {
      final badId = await receptionRepo.create(
        Reception(
          clientId: 'client-1',
          date: DateTime(2026, 6, 15),
          status: ReceptionStatus.PENDING_VALIDATION,
        ),
        [],
      );
      await receptionRepo.create(
        Reception(
          clientId: 'client-2',
          date: DateTime(2026, 6, 16),
          status: ReceptionStatus.PENDING_VALIDATION,
        ),
        [],
      );

      await tester.pumpWidget(
        _buildTestable(viewModel, rejectedIds: Stream.value({badId})),
      );
      await tester.pumpAndSettle();

      final badTile = find.ancestor(
        of: find.text('Cliente client-1'),
        matching: find.byType(ListItemTile),
      );
      final okTile = find.ancestor(
        of: find.text('Cliente client-2'),
        matching: find.byType(ListItemTile),
      );
      expect(
        find.descendant(of: badTile, matching: find.text('Error de envío')),
        findsOneWidget,
      );
      expect(
        find.descendant(of: okTile, matching: find.text('Error de envío')),
        findsNothing,
      );
    });
  });
}
