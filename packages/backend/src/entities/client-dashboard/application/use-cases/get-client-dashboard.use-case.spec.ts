import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ClientUserReaderPort } from '../../../client/application/client.ports';
import type {
  ClientDashboardClockPort,
  ClientDashboardReaderPort,
  ClientDashboardStockReaderPort,
} from '../client-dashboard.ports';
import type { ClientDashboardSourceData } from '../../domain/client-dashboard.types';
import { ClientNotLinkedError, InvalidInputError } from '../../domain/errors';
import { GetClientDashboardUseCase } from './get-client-dashboard.use-case';

const fixedNow = new Date(2026, 8, 10, 12, 0, 0);

const sampleSource: ClientDashboardSourceData = {
  client: { id: 'client-1', name: 'Eliggi Producciones' },
  farms: [{ id: 'farm-1', name: 'Agro-Sur', location: null, surface: 100 }],
  lots: [
    {
      id: 'lot-1',
      farmId: 'farm-1',
      name: 'Lote 1',
      coords: null,
      polygon: null,
      area: 100,
      crop: 'Soja',
      campaign: '2025/2026',
      active: true,
      history: { labors: [], recipes: [] },
    },
  ],
  approvedReports: [],
  tasks: [],
  activeRecipes: [],
  receptions: [],
};

describe('GetClientDashboardUseCase', () => {
  let clientUserReader: jest.Mocked<ClientUserReaderPort>;
  let dashboardReader: jest.Mocked<ClientDashboardReaderPort>;
  let stockReader: jest.Mocked<ClientDashboardStockReaderPort>;
  let clock: jest.Mocked<ClientDashboardClockPort>;
  let useCase: GetClientDashboardUseCase;

  beforeEach(() => {
    clientUserReader = { findClientIdByUserId: jest.fn() };
    dashboardReader = { readClientSourceData: jest.fn() };
    stockReader = { readStockBalance: jest.fn() };
    clock = { now: jest.fn().mockReturnValue(fixedNow) };

    useCase = new GetClientDashboardUseCase(
      clientUserReader,
      dashboardReader,
      stockReader,
      clock,
    );
  });

  it('keeps domain and application free of NestJS and Prisma imports', () => {
    const basePath = join(process.cwd(), 'src/entities/client-dashboard');
    const files = [
      'domain/errors.ts',
      'domain/client-dashboard.types.ts',
      'domain/client-dashboard.rules.ts',
      'application/client-dashboard.ports.ts',
      'application/use-cases/get-client-dashboard.use-case.ts',
    ];

    const contents = files
      .map((file) => readFileSync(join(basePath, file), 'utf8'))
      .join('\n');

    expect(contents).not.toContain('@nestjs/common');
    expect(contents).not.toContain('PrismaService');
    expect(contents).not.toContain('prisma/generated');
  });

  it('rejects empty userId or tenantId before calling any port', async () => {
    await expect(
      useCase.execute({ userId: '   ', tenantId: 'tenant-1' }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    await expect(
      useCase.execute({ userId: 'user-1', tenantId: '   ' }),
    ).rejects.toBeInstanceOf(InvalidInputError);

    expect(clientUserReader.findClientIdByUserId).not.toHaveBeenCalled();
  });

  it('throws ClientNotLinkedError when user has no linked client', async () => {
    clientUserReader.findClientIdByUserId.mockResolvedValue(null);

    await expect(
      useCase.execute({ userId: 'user-1', tenantId: 'tenant-1' }),
    ).rejects.toBeInstanceOf(ClientNotLinkedError);

    expect(dashboardReader.readClientSourceData).not.toHaveBeenCalled();
    expect(stockReader.readStockBalance).not.toHaveBeenCalled();
  });

  it('throws ClientNotLinkedError when linked client does not exist', async () => {
    clientUserReader.findClientIdByUserId.mockResolvedValue('client-1');
    dashboardReader.readClientSourceData.mockResolvedValue(null);
    stockReader.readStockBalance.mockResolvedValue([]);

    await expect(
      useCase.execute({ userId: 'user-1', tenantId: 'tenant-1' }),
    ).rejects.toBeInstanceOf(ClientNotLinkedError);
  });

  it('builds the dashboard strictly for the resolved client and applies filters', async () => {
    clientUserReader.findClientIdByUserId.mockResolvedValue('client-1');
    dashboardReader.readClientSourceData.mockResolvedValue(sampleSource);
    stockReader.readStockBalance.mockResolvedValue([]);

    const result = await useCase.execute(
      { userId: '  user-1  ', tenantId: '  tenant-1  ' },
      {
        farmId: 'farm-1',
        campaign: '2025/2026',
      },
    );

    expect(clientUserReader.findClientIdByUserId).toHaveBeenCalledWith({
      userId: 'user-1',
      tenantId: 'tenant-1',
    });
    expect(dashboardReader.readClientSourceData).toHaveBeenCalledWith(
      'client-1',
    );
    expect(stockReader.readStockBalance).toHaveBeenCalledWith('client-1');
    expect(result.client).toEqual({
      id: 'client-1',
      name: 'Eliggi Producciones',
    });
    expect(result.appliedFilters).toEqual({
      farmId: 'farm-1',
      campaign: '2025/2026',
      from: null,
      to: null,
    });
    expect(result.lots).toHaveLength(1);
  });
});
