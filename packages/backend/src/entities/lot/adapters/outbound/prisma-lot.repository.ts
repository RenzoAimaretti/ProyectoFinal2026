import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../../prisma/generated/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { GeoJsonPolygon } from '../../domain/lot-polygon';
import { LotBoundingBox } from '../../domain/lot-bounding-box';
import { LotHasRelationsError } from '../../domain/errors';
import { LotRepositoryPort } from '../../application/lot.ports';
import {
  CreateLotInput,
  LotRecord,
  UpdateLotInput,
} from '../../application/lot.types';

/**
 * `polygon` comes back from Prisma as `JsonValue` and is narrowed here. The
 * lot module's own writes all pass through `LotPolygon.fromGeoJson`, so a row
 * written by `POST /lots` is always valid. That is not a database-wide
 * invariant: `packages/backend/src/entities/client/adapters/outbound/prisma-client.repository.ts`
 * also creates lots with `tx.lot.create`, and a direct SQL write can bypass
 * validation entirely. Those writers must not put a polygon in this column.
 */
type LotRow = Omit<LotRecord, 'polygon' | 'crop' | 'campaign'> & {
  polygon: unknown;
  crop?: string | null;
  campaign?: string | null;
};

@Injectable()
export class PrismaLotRepository implements LotRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async findAllByTenantId(tenantId: string): Promise<LotRecord[]> {
    const lots = await this.prisma.lot.findMany({
      where: { farm: { client: { tenantId } } },
    });

    return lots.map((lot) => this.toRecord(lot));
  }

  async findAllByClientId(clientId: string): Promise<LotRecord[]> {
    const lots = await this.prisma.lot.findMany({
      where: { farm: { clientId } },
    });

    return lots.map((lot) => this.toRecord(lot));
  }

  async findAllInBounds(
    scope: { tenantId: string } | { clientId: string },
    bbox: LotBoundingBox,
  ): Promise<LotRecord[]> {
    const { minLng, minLat, maxLng, maxLat } = bbox;
    const scopeFilter = 'tenantId' in scope
      ? Prisma.sql`c."tenantId" = ${scope.tenantId}`
      : Prisma.sql`f."clientId" = ${scope.clientId}`;
    const ids = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT l."id" FROM "Lot" l
      JOIN "Farm" f ON f."id" = l."farmId"
      JOIN "Client" c ON c."id" = f."clientId"
      WHERE l."polygonBBox" && box(point(${minLng}::float8, ${minLat}::float8), point(${maxLng}::float8, ${maxLat}::float8))
        AND ${scopeFilter}
    `);
    if (ids.length === 0) return [];
    const lots = await this.prisma.lot.findMany({
      where: {
        id: { in: ids.map(({ id }) => id) },
        farm: 'tenantId' in scope
          ? { client: { tenantId: scope.tenantId } }
          : { clientId: scope.clientId },
      },
    });
    return lots.map((lot) => this.toRecord(lot));
  }

  async findByIdForTenant(
    id: string,
    tenantId: string,
  ): Promise<LotRecord | null> {
    const lot = await this.prisma.lot.findFirst({
      where: { id, farm: { client: { tenantId } } },
    });

    return lot ? this.toRecord(lot) : null;
  }

  async findByNameAndFarmId(
    name: string,
    farmId: string,
  ): Promise<LotRecord | null> {
    const lot = await this.prisma.lot.findFirst({ where: { name, farmId } });

    return lot ? this.toRecord(lot) : null;
  }

  private async hasDirectRelationsIn(
    db: Pick<PrismaService, 'lot'>,
    id: string,
    tenantId: string,
  ): Promise<boolean> {
    const referenced = await db.lot.findFirst({
      where: {
        id,
        farm: { client: { tenantId } },
        OR: [
          { tasks: { some: {} } },
          { recipes: { some: {} } },
          { dailyReports: { some: {} } },
          { livestock: { some: {} } },
          { movements: { some: {} } },
        ],
      },
      select: { id: true },
    });
    return referenced !== null;
  }

  async deleteForTenant(id: string, tenantId: string): Promise<boolean> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Lock the parent before the final association check. A concurrent FK
        // insert must wait for this transaction, including optional SetNull FKs.
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT l."id" FROM "Lot" l
          JOIN "Farm" f ON f."id" = l."farmId"
          JOIN "Client" c ON c."id" = f."clientId"
          WHERE l."id" = ${id} AND c."tenantId" = ${tenantId}
          FOR UPDATE OF l
        `;
        if (locked.length === 0) return false;
        if (await this.hasDirectRelationsIn(tx, id, tenantId)) {
          throw new LotHasRelationsError(id);
        }
        const result = await tx.lot.deleteMany({
          where: { id, farm: { client: { tenantId } } },
        });
        return result.count > 0;
      });
    } catch (error) {
      // Restrictive FKs provide a final backstop; Livestock uses SET NULL, so
      // only the row lock plus in-transaction association check protects it.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new LotHasRelationsError(id);
      }
      throw error;
    }
  }

  async create(data: CreateLotInput): Promise<LotRecord> {
    const lot = await this.prisma.lot.create({
      data: {
        name: data.name,
        farmId: data.farmId,
        ...(data.coords !== undefined ? { coords: data.coords } : {}),
        ...(data.polygon !== undefined
          ? { polygon: data.polygon as Prisma.InputJsonValue }
          : {}),
        ...(data.crop !== undefined ? { crop: data.crop } : {}),
        ...(data.campaign !== undefined ? { campaign: data.campaign } : {}),
        area: data.area,
      },
    });

    return this.toRecord(lot);
  }

  async updateForTenant(
    id: string,
    tenantId: string,
    data: UpdateLotInput,
  ): Promise<LotRecord> {
    const lot = await this.prisma.lot.findFirst({
      where: { id, farm: { client: { tenantId } } },
      select: { id: true },
    });

    if (!lot) {
      throw new Error(`Lot with id ${id} not found for tenant ${tenantId}`);
    }

    const updated = await this.prisma.lot.update({
      where: { id: lot.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.farmId !== undefined ? { farmId: data.farmId } : {}),
        ...(data.coords !== undefined ? { coords: data.coords } : {}),
        ...(data.polygon !== undefined
          ? { polygon: data.polygon as Prisma.InputJsonValue }
          : {}),
        ...(data.area !== undefined ? { area: data.area } : {}),
        ...(data.crop !== undefined ? { crop: data.crop } : {}),
        ...(data.campaign !== undefined ? { campaign: data.campaign } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
      },
    });

    return this.toRecord(updated);
  }

  private toRecord(lot: LotRow): LotRecord {
    return {
      ...lot,
      crop: lot.crop ?? null,
      campaign: lot.campaign ?? null,
      polygon: lot.polygon as GeoJsonPolygon | null,
    };
  }
}
