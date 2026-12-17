import '../errors.dart';
import '../models/task.dart';
import '../repositories/recipe_reader.dart';

/// R009: a daily report can only be loaded on a lot with an agronomic recipe.
///
/// The wizard checks it when the operator starts the load, and
/// `CreateDailyReportUseCase` checks it again on save (H23).
class RecipeRequirement {
  const RecipeRequirement(this._recipeReader);

  final RecipeReader _recipeReader;

  /// Throws [LotWithoutRecipeException] when the lot of [task] has no recipe.
  /// The message names the lot, never its id.
  Future<void> ensureFor(Task task) async {
    final recipes = await _recipeReader.watchByLot(task.lotId).first;
    if (recipes.isEmpty) {
      throw LotWithoutRecipeException(task.lotId, lotName: task.lotName);
    }
  }
}
