import {
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
} from '../../domain/errors';
import { LotPolygon } from '../../domain/lot-polygon';
import { FarmReaderPort, LotRepositoryPort } from '../lot.ports';
import { LotRecord, UpdateLotInput } from '../lot.types';
import {
  assertPositiveNumber,
  assertRequiredString,
  normalizeOptionalText,
} from '../lot.validation';

export class UpdateLotUseCase {
  constructor(
    private readonly repository: LotRepositoryPort,
    private readonly farmReader: FarmReaderPort,
  ) {}

  async execute(
    id: string,
    tenantId: string,
    data?: UpdateLotInput,
  ): Promise<LotRecord> {
    if (!data) {
      throw new InvalidInputError('No data provided for update');
    }

    const sanitizedData: UpdateLotInput = {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.farmId !== undefined ? { farmId: data.farmId } : {}),
      ...(data.coords !== undefined ? { coords: data.coords } : {}),
      ...(data.polygon !== undefined ? { polygon: data.polygon } : {}),
      ...(data.area !== undefined ? { area: data.area } : {}),
      ...(data.crop !== undefined ? { crop: data.crop } : {}),
      ...(data.campaign !== undefined ? { campaign: data.campaign } : {}),
      ...(data.active !== undefined ? { active: data.active } : {}),
    };

    if (Object.keys(sanitizedData).length === 0) {
      throw new InvalidInputError('No data provided for update');
    }

    const crop = normalizeOptionalText(sanitizedData.crop, 'crop');
    const campaign = normalizeOptionalText(sanitizedData.campaign, 'campaign');

    const lot = await this.repository.findByIdForTenant(id, tenantId);
    if (!lot) {
      throw new EntityNotFoundError(`Lot with id ${id} not found`);
    }

    const updateData: UpdateLotInput = {};

    if (sanitizedData.name !== undefined) {
      updateData.name = sanitizedData.name;
    }

    if (sanitizedData.coords !== undefined) {
      updateData.coords = sanitizedData.coords;
    }

    if (sanitizedData.polygon !== undefined && sanitizedData.polygon !== null) {
      const polygon = LotPolygon.fromGeoJson(sanitizedData.polygon);
      updateData.polygon = polygon.toGeoJson();
      // The surface the user states wins: the polygon is a sketch drawn over a
      // map and its computed area is only an approximation. The derived value is
      // a fallback for when no area was provided at all.
      if (sanitizedData.area === undefined) {
        updateData.area = polygon.areaHectares();
      }
    }

    if (sanitizedData.farmId !== undefined) {
      const farmId = assertRequiredString(sanitizedData.farmId, 'farmId');
      const farm = await this.farmReader.findByIdForTenant(farmId, tenantId);
      if (!farm) {
        throw new InvalidRelationError(
          'Farm does not belong to the current company',
        );
      }

      updateData.farmId = farmId;
    }

    if (sanitizedData.area !== undefined) {
      updateData.area = assertPositiveNumber(sanitizedData.area, 'area');
    }

    if (crop !== undefined) {
      updateData.crop = crop;
    }

    if (campaign !== undefined) {
      updateData.campaign = campaign;
    }

    if (sanitizedData.active !== undefined) {
      updateData.active = sanitizedData.active;
    }

    return this.repository.updateForTenant(id, tenantId, updateData);
  }
}
