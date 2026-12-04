import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DuplicateEntityError,
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
  LotHasRelationsError,
} from '../../domain/errors';
import type { GeoJsonPolygon } from '../../domain/lot-polygon';
import { FarmReaderPort, LotRepositoryPort } from '../lot.ports';
import { CreateLotInput, UpdateLotInput } from '../lot.types';
import { CreateLotUseCase } from './create-lot.use-case';
import { DeleteLotUseCase } from './delete-lot.use-case';
import { FindAllLotsUseCase } from './find-all-lots.use-case';
import { FindLotUseCase } from './find-lot.use-case';
import { UpdateLotUseCase } from './update-lot.use-case';

const baseLot = {
  id: 'lot-1',
  farmId: 'farm-1',
  name: 'North pasture',
  coords: '0,0',
  polygon: null,
  area: 12.5,
  crop: null,
  campaign: null,
  active: true,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  version: 1,
  deleted: false,
};

function createPorts() {
  const repository: jest.Mocked<LotRepositoryPort> = {
    findAllByTenantId: jest.fn(),
    findAllByClientId: jest.fn(),
    findAllInBounds: jest.fn(),
    findByIdForTenant: jest.fn(),
    findByNameAndFarmId: jest.fn(),
    create: jest.fn(),
    updateForTenant: jest.fn(),
    deleteForTenant: jest.fn(),
  };

  const farmReader: jest.Mocked<FarmReaderPort> = {
    findByIdForTenant: jest.fn(),
  };

  return { repository, farmReader };
}

describe('Lot use cases', () => {
  it('keeps application and domain free of NestJS and Prisma imports', () => {
    const basePath = join(process.cwd(), 'src/entities/lot');
    const files = [
      'domain/errors.ts',
      'domain/lot-polygon.ts',
      'domain/lot-state.ts',
      'application/lot.ports.ts',
      'application/lot.types.ts',
      'application/lot.validation.ts',
      'application/use-cases/create-lot.use-case.ts',
      'application/use-cases/delete-lot.use-case.ts',
      'application/use-cases/derive-lot-states.use-case.ts',
      'application/use-cases/find-all-lots.use-case.ts',
      'application/use-cases/find-lot.use-case.ts',
      'application/use-cases/update-lot.use-case.ts',
    ];

    const contents = files
      .map((file) => readFileSync(join(basePath, file), 'utf8'))
      .join('\n');

    expect(contents).not.toContain('@nestjs/common');
    expect(contents).not.toContain('PrismaService');
    expect(contents).not.toContain('prisma/generated');
  });

  describe('DeleteLotUseCase', () => {
    it.each(['missing', 'cross-tenant'])('rejects a %s lot without a prior read', async () => {
      const { repository } = createPorts();
      repository.deleteForTenant.mockResolvedValue(false);
      await expect(new DeleteLotUseCase(repository).execute('lot-1', 'tenant-2')).rejects.toThrow('Lot with id lot-1 not found');
      expect(repository.deleteForTenant).toHaveBeenCalledWith('lot-1', 'tenant-2');
      expect(repository.findByIdForTenant).not.toHaveBeenCalled();
    });

    it('propagates a guarded relationship conflict without reading first', async () => {
      const { repository } = createPorts();
      repository.deleteForTenant.mockRejectedValue(new LotHasRelationsError('lot-1'));
      await expect(new DeleteLotUseCase(repository).execute('lot-1', 'tenant-1')).rejects.toBeInstanceOf(LotHasRelationsError);
      expect(repository.findByIdForTenant).not.toHaveBeenCalled();
    });

    it('deletes only an unreferenced tenant lot', async () => {
      const { repository } = createPorts();
      repository.deleteForTenant.mockResolvedValue(true);
      await expect(new DeleteLotUseCase(repository).execute('lot-1', 'tenant-1')).resolves.toBeUndefined();
      expect(repository.deleteForTenant).toHaveBeenCalledWith('lot-1', 'tenant-1');
    });
  });

  describe('FindAllLotsUseCase', () => {
    it('passes validated bounds with the tenant or client scope', async () => {
      const { repository } = createPorts();
      repository.findAllInBounds.mockResolvedValue([baseLot]);
      const useCase = new FindAllLotsUseCase(repository);
      await expect(useCase.execute('tenant-1', '-63,-34,-62,-33')).resolves.toEqual([baseLot]);
      expect(repository.findAllInBounds).toHaveBeenCalledWith(
        { tenantId: 'tenant-1' },
        expect.objectContaining({ minLng: -63, minLat: -34, maxLng: -62, maxLat: -33 }),
      );
      await useCase.executeByClient('client-1', '-63,-34,-62,-33');
      expect(repository.findAllInBounds).toHaveBeenLastCalledWith(
        { clientId: 'client-1' }, expect.anything(),
      );
    });

    it.each([
      [null, 'bbox must contain four comma-separated numbers'],
      [['0', '1', '2', '3'], 'bbox must contain four comma-separated numbers'],
      ['1,2,3', 'bbox must contain four comma-separated numbers'],
      ['1,2,3,4,5', 'bbox must contain four comma-separated numbers'],
      ['1,,3,4', 'bbox must contain four finite numbers'],
      ['1,NaN,3,4', 'bbox must contain four finite numbers'],
      ['1,Infinity,3,4', 'bbox must contain four finite numbers'],
      ['-181,0,1,1', 'bbox longitude must be between -180 and 180'],
      ['0,0,181,1', 'bbox longitude must be between -180 and 180'],
      ['0,-91,1,1', 'bbox latitude must be between -90 and 90'],
      ['0,0,1,91', 'bbox latitude must be between -90 and 90'],
      ['1,0,1,1', 'bbox minimum must be less than maximum'],
      ['0,1,1,0', 'bbox minimum must be less than maximum'],
    ])('rejects malformed bbox %p before reading', async (bbox, message) => {
      const { repository } = createPorts();
      const useCase = new FindAllLotsUseCase(repository);
      await expect(useCase.execute('tenant-1', bbox)).rejects.toThrow(message);
      await expect(useCase.executeByClient('client-1', bbox)).rejects.toThrow(message);
      expect(Object.values(repository).every((mock) => mock.mock.calls.length === 0)).toBe(true);
    });
    it('returns only lots for the provided company', async () => {
      const { repository } = createPorts();
      repository.findAllByTenantId.mockResolvedValue([baseLot]);

      const useCase = new FindAllLotsUseCase(repository);

      await expect(useCase.execute('company-1')).resolves.toEqual([baseLot]);

      expect(repository.findAllByTenantId).toHaveBeenCalledWith('company-1');
    });

    it('returns an empty list when there are no lots', async () => {
      const { repository } = createPorts();
      repository.findAllByTenantId.mockResolvedValue([]);

      const useCase = new FindAllLotsUseCase(repository);

      await expect(useCase.execute('company-2')).resolves.toEqual([]);

      expect(repository.findAllByTenantId).toHaveBeenCalledWith('company-2');
    });
  });

  describe('FindLotUseCase', () => {
    it('returns a lot by id within the current company', async () => {
      const { repository } = createPorts();
      repository.findByIdForTenant.mockResolvedValue(baseLot);

      const useCase = new FindLotUseCase(repository);

      await expect(useCase.execute('lot-1', 'company-1')).resolves.toEqual(
        baseLot,
      );

      expect(repository.findByIdForTenant).toHaveBeenCalledWith(
        'lot-1',
        'company-1',
      );
    });

    it('rejects missing lot outside the current company', async () => {
      const { repository } = createPorts();
      repository.findByIdForTenant.mockResolvedValue(null);

      const useCase = new FindLotUseCase(repository);

      await expect(useCase.execute('lot-1', 'company-2')).rejects.toBeInstanceOf(
        EntityNotFoundError,
      );

      expect(repository.findByIdForTenant).toHaveBeenCalledWith(
        'lot-1',
        'company-2',
      );
    });
  });

  describe('CreateLotUseCase', () => {
    let repository: jest.Mocked<LotRepositoryPort>;
    let farmReader: jest.Mocked<FarmReaderPort>;
    let useCase: CreateLotUseCase;

    beforeEach(() => {
      ({ repository, farmReader } = createPorts());
      useCase = new CreateLotUseCase(repository, farmReader);
    });

    it.each([
      ['name', undefined],
      ['farmId', ''],
      ['area', 0],
    ])('rejects invalid required %s', async (field, value) => {
      const input: CreateLotInput = {
        name: 'North pasture',
        farmId: 'farm-1',
        coords: '0,0',
        area: 12.5,
      };

      (input as Record<string, unknown>)[field] = value;

      await expect(useCase.execute('company-1', input)).rejects.toBeInstanceOf(
        InvalidInputError,
      );
    });

    it('rejects missing farm', async () => {
      farmReader.findByIdForTenant.mockResolvedValue(null);

      await expect(
        useCase.execute('company-1', {
          name: 'North pasture',
          farmId: 'farm-1',
          coords: '0,0',
          area: 12.5,
        }),
      ).rejects.toBeInstanceOf(InvalidRelationError);
    });

    it('rejects duplicate lot name within the same farm', async () => {
      farmReader.findByIdForTenant.mockResolvedValue({ id: 'farm-1' });
      repository.findByNameAndFarmId.mockResolvedValue(baseLot);

      await expect(
        useCase.execute('company-1', {
          name: 'North pasture',
          farmId: 'farm-1',
          coords: '0,0',
          area: 12.5,
        }),
      ).rejects.toBeInstanceOf(DuplicateEntityError);
    });

    it('creates lot', async () => {
      farmReader.findByIdForTenant.mockResolvedValue({ id: 'farm-1' });
      repository.findByNameAndFarmId.mockResolvedValue(null);
      repository.create.mockResolvedValue(baseLot);

      await expect(
        useCase.execute('company-1', {
          name: 'North pasture',
          farmId: 'farm-1',
          coords: '0,0',
          area: 12.5,
        }),
      ).resolves.toEqual(baseLot);

      expect(repository.create).toHaveBeenCalledWith({
        name: 'North pasture',
        farmId: 'farm-1',
        coords: '0,0',
        area: 12.5,
      });
      expect(farmReader.findByIdForTenant).toHaveBeenCalledWith(
        'farm-1',
        'company-1',
      );
    });

    it('rejects farm from another company', async () => {
      farmReader.findByIdForTenant.mockResolvedValue(null);

      await expect(
        useCase.execute('company-1', {
          name: 'North pasture',
          farmId: 'farm-2',
          coords: '0,0',
          area: 12.5,
        }),
      ).rejects.toBeInstanceOf(InvalidRelationError);
    });

    it('creates a lot with trimmed crop and campaign and rejects invalid crop/campaign', async () => {
      farmReader.findByIdForTenant.mockResolvedValue({ id: 'farm-1' });
      repository.findByNameAndFarmId.mockResolvedValue(null);
      repository.create.mockResolvedValue({
        ...baseLot,
        crop: 'Soja',
        campaign: '2025/2026',
      });

      await expect(
        useCase.execute('company-1', {
          name: 'North pasture',
          farmId: 'farm-1',
          area: 12.5,
          crop: '  Soja  ',
          campaign: ' 2025/2026 ',
        }),
      ).resolves.toEqual({ ...baseLot, crop: 'Soja', campaign: '2025/2026' });

      expect(repository.create).toHaveBeenCalledWith({
        name: 'North pasture',
        farmId: 'farm-1',
        area: 12.5,
        crop: 'Soja',
        campaign: '2025/2026',
      });

      await expect(
        useCase.execute('company-1', {
          name: 'North pasture',
          farmId: 'farm-1',
          area: 12.5,
          crop: 123 as unknown as string,
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);

      await expect(
        useCase.execute('company-1', {
          name: 'North pasture',
          farmId: 'farm-1',
          area: 12.5,
          campaign: 'x'.repeat(81),
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });
  });

  describe('UpdateLotUseCase', () => {
    let repository: jest.Mocked<LotRepositoryPort>;
    let farmReader: jest.Mocked<FarmReaderPort>;
    let useCase: UpdateLotUseCase;

    beforeEach(() => {
      ({ repository, farmReader } = createPorts());
      useCase = new UpdateLotUseCase(repository, farmReader);
    });

    it.each([undefined, {}, { area: 0 }])(
      'rejects invalid update payload %p',
      async (input) => {
        if (input && typeof input === 'object' && !Array.isArray(input)) {
          repository.findByIdForTenant.mockResolvedValue(baseLot);
        }

        await expect(
          useCase.execute('lot-1', 'company-1', input as UpdateLotInput),
        ).rejects.toBeInstanceOf(InvalidInputError);
      },
    );

    it('rejects missing lot', async () => {
      repository.findByIdForTenant.mockResolvedValue(null);

      await expect(
        useCase.execute('lot-1', 'company-1', {
          name: 'New pasture',
        }),
      ).rejects.toBeInstanceOf(EntityNotFoundError);
    });

    it('rejects farm from another company when farmId changes', async () => {
      repository.findByIdForTenant.mockResolvedValue(baseLot);
      farmReader.findByIdForTenant.mockResolvedValue(null);

      await expect(
        useCase.execute('lot-1', 'company-1', {
          farmId: 'farm-2',
        }),
      ).rejects.toBeInstanceOf(InvalidRelationError);
    });

    it('updates lot', async () => {
      repository.findByIdForTenant.mockResolvedValue(baseLot);
      farmReader.findByIdForTenant.mockResolvedValue({ id: 'farm-1' });
      repository.updateForTenant.mockResolvedValue({
        ...baseLot,
        name: 'South pasture',
      });

      await expect(
        useCase.execute('lot-1', 'company-1', {
          name: 'South pasture',
          farmId: 'farm-1',
        }),
      ).resolves.toEqual({ ...baseLot, name: 'South pasture' });

      expect(repository.findByIdForTenant).toHaveBeenCalledWith(
        'lot-1',
        'company-1',
      );
      expect(repository.updateForTenant).toHaveBeenCalledWith('lot-1', 'company-1', {
        name: 'South pasture',
        farmId: 'farm-1',
      });
    });

    it('rejects farm from another company when updating the farm relation', async () => {
      repository.findByIdForTenant.mockResolvedValue(baseLot);
      farmReader.findByIdForTenant.mockResolvedValue(null);

      await expect(
        useCase.execute('lot-1', 'company-1', {
          farmId: 'farm-2',
        }),
      ).rejects.toBeInstanceOf(InvalidRelationError);
    });

    it('updates crop and campaign and clears them when null or whitespace', async () => {
      repository.findByIdForTenant.mockResolvedValue(baseLot);
      repository.updateForTenant.mockResolvedValue({
        ...baseLot,
        crop: 'Maíz',
        campaign: null,
      });

      await useCase.execute('lot-1', 'company-1', {
        crop: '  Maíz ',
        campaign: '   ',
      });

      expect(repository.updateForTenant).toHaveBeenCalledWith('lot-1', 'company-1', {
        crop: 'Maíz',
        campaign: null,
      });

      await expect(
        useCase.execute('lot-1', 'company-1', {
          crop: 'x'.repeat(81),
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });
  });

  describe('Lot polygon contract', () => {
    const square: GeoJsonPolygon = {
      type: 'Polygon',
      coordinates: [
        [
          [-62.3, -33.4],
          [-62.2, -33.4],
          [-62.2, -33.3],
          [-62.3, -33.3],
          [-62.3, -33.4],
        ],
      ],
    };

    it('creates a lot from a polygon without any legacy coords string', async () => {
      const { repository, farmReader } = createPorts();
      farmReader.findByIdForTenant.mockResolvedValue({ id: 'farm-1' });
      repository.findByNameAndFarmId.mockResolvedValue(null);
      repository.create.mockResolvedValue({
        ...baseLot,
        coords: null,
        polygon: square,
      });

      const useCase = new CreateLotUseCase(repository, farmReader);

      await expect(
        useCase.execute('company-1', {
          name: 'North pasture',
          farmId: 'farm-1',
          polygon: square,
          area: 12.5,
        }),
      ).resolves.toEqual({ ...baseLot, coords: null, polygon: square });

      expect(repository.create).toHaveBeenCalledWith({
        name: 'North pasture',
        farmId: 'farm-1',
        polygon: square,
        area: 12.5,
      });
    });

    it('creates a lot with neither a coords string nor a polygon', async () => {
      const { repository, farmReader } = createPorts();
      farmReader.findByIdForTenant.mockResolvedValue({ id: 'farm-1' });
      repository.findByNameAndFarmId.mockResolvedValue(null);
      repository.create.mockResolvedValue(baseLot);

      const useCase = new CreateLotUseCase(repository, farmReader);

      await expect(
        useCase.execute('company-1', {
          name: 'North pasture',
          farmId: 'farm-1',
          area: 12.5,
        }),
      ).resolves.toEqual(baseLot);

      expect(repository.create).toHaveBeenCalledWith({
        name: 'North pasture',
        farmId: 'farm-1',
        area: 12.5,
      });
    });

    it('still creates a lot from a legacy coords string', async () => {
      const { repository, farmReader } = createPorts();
      farmReader.findByIdForTenant.mockResolvedValue({ id: 'farm-1' });
      repository.findByNameAndFarmId.mockResolvedValue(null);
      repository.create.mockResolvedValue(baseLot);

      const useCase = new CreateLotUseCase(repository, farmReader);

      await expect(
        useCase.execute('company-1', {
          name: 'North pasture',
          farmId: 'farm-1',
          coords: "33° 23' S · 62° 18' O",
          area: 12.5,
        }),
      ).resolves.toEqual(baseLot);

      expect(repository.create).toHaveBeenCalledWith({
        name: 'North pasture',
        farmId: 'farm-1',
        coords: "33° 23' S · 62° 18' O",
        area: 12.5,
      });
    });

    it('still rejects an empty coords string when one is provided', async () => {
      const { repository, farmReader } = createPorts();
      farmReader.findByIdForTenant.mockResolvedValue({ id: 'farm-1' });

      const useCase = new CreateLotUseCase(repository, farmReader);

      const error = await useCase
        .execute('company-1', {
          name: 'North pasture',
          farmId: 'farm-1',
          coords: '   ',
          area: 12.5,
        })
        .catch((thrown: unknown) => thrown);

      expect(error).toBeInstanceOf(InvalidInputError);
      expect((error as Error).message).toBe('coords is required');
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('rejects an invalid polygon on create with the exact domain message and writes nothing', async () => {
      const { repository, farmReader } = createPorts();
      farmReader.findByIdForTenant.mockResolvedValue({ id: 'farm-1' });
      repository.findByNameAndFarmId.mockResolvedValue(null);

      const useCase = new CreateLotUseCase(repository, farmReader);

      const error = await useCase
        .execute('company-1', {
          name: 'North pasture',
          farmId: 'farm-1',
          polygon: {
            type: 'Polygon',
            coordinates: [
              [
                [0, 0],
                [1, 1],
                [0, 0],
              ],
            ],
          },
          area: 12.5,
        })
        .catch((thrown: unknown) => thrown);

      expect(error).toBeInstanceOf(InvalidInputError);
      expect((error as Error).message).toBe(
        'polygon ring must contain at least 3 distinct positions',
      );
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('keeps the area the user states instead of the one derived from the polygon', async () => {
      const { repository, farmReader } = createPorts();
      repository.findByIdForTenant.mockResolvedValue(baseLot);
      repository.updateForTenant.mockResolvedValue({
        ...baseLot,
        polygon: square,
      });

      const useCase = new UpdateLotUseCase(repository, farmReader);

      await useCase.execute('lot-1', 'company-1', {
        polygon: square,
        area: 42,
      });

      const [, , update] = repository.updateForTenant.mock.calls[0];
      expect(update.area).toBe(42);
    });

    it('falls back to the polygon area when the user states none', async () => {
      const { repository, farmReader } = createPorts();
      repository.findByIdForTenant.mockResolvedValue(baseLot);
      repository.updateForTenant.mockResolvedValue({
        ...baseLot,
        polygon: square,
      });

      const useCase = new UpdateLotUseCase(repository, farmReader);

      await useCase.execute('lot-1', 'company-1', { polygon: square });

      const radians = (degrees: number) => (degrees * Math.PI) / 180;
      const expectedHectares =
        (6_371_008.8 ** 2 *
          radians(0.1) *
          (Math.sin(radians(-33.3)) - Math.sin(radians(-33.4)))) /
        10_000;
      const [, , update] = repository.updateForTenant.mock.calls[0];
      expect(update.area).toBeCloseTo(expectedHectares, 6);
    });

    it('keeps an explicit area-only update without changing the polygon', async () => {
      const { repository, farmReader } = createPorts();
      repository.findByIdForTenant.mockResolvedValue(baseLot);
      repository.updateForTenant.mockResolvedValue({ ...baseLot, area: 20 });

      const useCase = new UpdateLotUseCase(repository, farmReader);
      await useCase.execute('lot-1', 'company-1', { area: 20 });

      expect(repository.updateForTenant).toHaveBeenCalledWith(
        'lot-1',
        'company-1',
        { area: 20 },
      );
    });

    it('rejects an invalid polygon on update with the exact domain message and writes nothing', async () => {
      const { repository, farmReader } = createPorts();
      repository.findByIdForTenant.mockResolvedValue(baseLot);

      const useCase = new UpdateLotUseCase(repository, farmReader);

      const error = await useCase
        .execute('lot-1', 'company-1', {
          polygon: {
            type: 'Polygon',
            coordinates: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1],
              ],
            ],
          },
        })
        .catch((thrown: unknown) => thrown);

      expect(error).toBeInstanceOf(InvalidInputError);
      expect((error as Error).message).toBe(
        'polygon ring must be closed: the first and last position must match',
      );
      expect(repository.updateForTenant).not.toHaveBeenCalled();
    });

    it('leaves the polygon alone when the update omits it', async () => {
      const { repository, farmReader } = createPorts();
      repository.findByIdForTenant.mockResolvedValue(baseLot);
      repository.updateForTenant.mockResolvedValue({
        ...baseLot,
        name: 'South pasture',
      });

      const useCase = new UpdateLotUseCase(repository, farmReader);

      await useCase.execute('lot-1', 'company-1', { name: 'South pasture' });

      expect(repository.updateForTenant).toHaveBeenCalledWith(
        'lot-1',
        'company-1',
        { name: 'South pasture' },
      );
    });
  });
});
