import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import { RecipeSourceReaderPort } from '../../application/task.ports';

/**
 * Reads the recipe a re-application task points at, scoped to the caller tenant
 * through `recipe -> lot -> farm -> client`. Returns only the facts the task
 * creation rule needs to reject foreign or cross-lot references.
 */
@Injectable()
export class PrismaRecipeSourceReader implements RecipeSourceReaderPort {
  constructor(private readonly prisma: PrismaService) {}

  async findByIdForTenant(
    id: string,
    tenantId: string,
  ): Promise<{ id: string; lotId: string } | null> {
    const recipe = await this.prisma.recipe.findFirst({
      where: { id, lot: { farm: { client: { tenantId } } } },
      select: { id: true, lotId: true },
    });

    return recipe ? { id: recipe.id, lotId: recipe.lotId } : null;
  }
}
