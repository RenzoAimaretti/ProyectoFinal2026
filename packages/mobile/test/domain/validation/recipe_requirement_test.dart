import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/catalogs.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/models/task.dart';
import 'package:mobile/domain/validation/recipe_requirement.dart';

import '../usecases/fakes.dart';

void main() {
  late FakeRecipeReader recipeReader;
  late RecipeRequirement sut;

  const task = Task(
    id: 'task-1',
    lotId: 'lot-1',
    laborTypeId: 'labor-1',
    status: TaskStatus.PENDING,
    lotName: 'Lote N°1',
  );

  setUp(() {
    recipeReader = FakeRecipeReader();
    sut = RecipeRequirement(recipeReader);
  });

  group('H23 — R009: RecipeRequirement.ensureFor', () {
    test('a lot without a recipe blocks the load and names the lot', () {
      expect(
        () => sut.ensureFor(task),
        throwsA(
          isA<LotWithoutRecipeException>().having(
            (e) => e.message,
            'message',
            'Lote N°1 no tiene una receta agronómica asociada',
          ),
        ),
      );
    });

    test('a lot with a recipe lets the load start', () async {
      recipeReader.seedRecipe(
        Recipe(
          id: 'recipe-1',
          lotId: 'lot-1',
          date: DateTime(2026),
          status: 'ACTIVE',
          createdAt: DateTime(2026),
          updatedAt: DateTime(2026),
        ),
      );

      await expectLater(sut.ensureFor(task), completes);
    });

    test('a recipe of another lot does not count', () {
      recipeReader.seedRecipe(
        Recipe(
          id: 'recipe-2',
          lotId: 'lot-2',
          date: DateTime(2026),
          status: 'ACTIVE',
          createdAt: DateTime(2026),
          updatedAt: DateTime(2026),
        ),
      );

      expect(
        () => sut.ensureFor(task),
        throwsA(isA<LotWithoutRecipeException>()),
      );
    });
  });
}
