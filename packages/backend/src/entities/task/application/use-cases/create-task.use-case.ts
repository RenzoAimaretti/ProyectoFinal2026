import { InvalidRelationError } from '../../domain/errors';
import {
  LaborTypeReaderPort,
  LotReaderPort,
  RecipeSourceReaderPort,
  TaskRepositoryPort,
} from '../task.ports';
import { CreateTaskInput, TaskOutput } from '../task.types';
import {
  assertRequiredString,
  normalizeOptionalId,
  normalizeRequiredDate,
} from '../task.validation';

export class CreateTaskUseCase {
  constructor(
    private readonly repository: TaskRepositoryPort,
    private readonly lotReader: LotReaderPort,
    private readonly laborTypeReader: LaborTypeReaderPort,
    private readonly recipeSourceReader: RecipeSourceReaderPort,
  ) {}

  async execute(tenantId: string, input: CreateTaskInput): Promise<TaskOutput> {
    const lotId = assertRequiredString(input?.lotId, 'lotId');
    const laborTypeId = assertRequiredString(input?.laborTypeId, 'laborTypeId');
    const startedAt = normalizeRequiredDate(input?.startedAt, 'startedAt');
    const sourceRecipeId = normalizeOptionalId(
      input?.sourceRecipeId,
      'sourceRecipeId',
    );

    const lot = await this.lotReader.findByIdForTenant(lotId, tenantId);
    if (!lot) {
      throw new InvalidRelationError(`Lot with id ${lotId} does not belong to company ${tenantId}`);
    }

    const laborType = await this.laborTypeReader.findByIdForTenant(laborTypeId, tenantId);
    if (!laborType) {
      throw new InvalidRelationError(
        `Labor type with id ${laborTypeId} does not belong to company ${tenantId}`,
      );
    }

    if (sourceRecipeId) {
      const sourceRecipe = await this.recipeSourceReader.findByIdForTenant(
        sourceRecipeId,
        tenantId,
      );
      if (!sourceRecipe) {
        throw new InvalidRelationError(
          `Recipe with id ${sourceRecipeId} does not belong to company ${tenantId}`,
        );
      }
      if (sourceRecipe.lotId !== lotId) {
        throw new InvalidRelationError(
          'The source recipe must belong to the same lot as the task',
        );
      }
    }

    // R2: whether a task needs a phytosanitary prescription is driven by the
    // LaborType.requiresPrescription column (never a name/description match). A
    // task that requires one is born SIN_RECETA; any other keeps the model
    // default (NO_REQUIERE), so the field is only sent when it must be set.
    const requiresPrescription = laborType.requiresPrescription === true;

    return this.repository.create({
      lotId,
      laborTypeId,
      startedAt,
      ...(sourceRecipeId ? { sourceRecipeId } : {}),
      ...(requiresPrescription ? { prescriptionStatus: 'SIN_RECETA' as const } : {}),
    });
  }
}
