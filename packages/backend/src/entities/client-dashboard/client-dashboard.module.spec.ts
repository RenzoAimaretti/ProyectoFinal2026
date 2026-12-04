import { Test } from '@nestjs/testing';
import { PrismaService } from '../../prisma/prisma.service';
import { CLIENT_USER_READER } from '../client/application/client.ports';
import { STOCK_BALANCE_SUMMARY_READER } from '../stock/application/stock.ports';
import {
  CLIENT_DASHBOARD_CLOCK,
  CLIENT_DASHBOARD_READER,
  CLIENT_DASHBOARD_STOCK_READER,
} from './application/client-dashboard.ports';
import { GetClientDashboardUseCase } from './application/use-cases/get-client-dashboard.use-case';
import { ClientDashboardModule } from './client-dashboard.module';

describe('ClientDashboardModule', () => {
  it('wires GetClientDashboardUseCase through its hexagonal ports', async () => {
    const clientUserReader = {
      findClientIdByUserId: jest.fn().mockResolvedValue('client-1'),
    };
    const dashboardReader = {
      readClientSourceData: jest.fn().mockResolvedValue({
        client: { id: 'client-1', name: 'Eliggi Producciones' },
        farms: [],
        lots: [],
        approvedReports: [],
        tasks: [],
        activeRecipes: [],
        receptions: [],
      }),
    };
    const stockReader = {
      readStockBalance: jest.fn().mockResolvedValue([]),
    };
    const clock = {
      now: jest.fn().mockReturnValue(new Date(2026, 8, 10, 12, 0, 0)),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [ClientDashboardModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(CLIENT_USER_READER)
      .useValue(clientUserReader)
      .overrideProvider(STOCK_BALANCE_SUMMARY_READER)
      .useValue({
        readClientSummaryData: jest.fn().mockResolvedValue({
          stocks: [],
          received: [],
          consumed: [],
          planned: [],
        }),
      })
      .overrideProvider(CLIENT_DASHBOARD_READER)
      .useValue(dashboardReader)
      .overrideProvider(CLIENT_DASHBOARD_STOCK_READER)
      .useValue(stockReader)
      .overrideProvider(CLIENT_DASHBOARD_CLOCK)
      .useValue(clock)
      .compile();

    const useCase = moduleRef.get(GetClientDashboardUseCase);
    expect(useCase).toBeInstanceOf(GetClientDashboardUseCase);

    const output = await useCase.execute({
      userId: 'user-1',
      tenantId: 'tenant-1',
    });
    expect(output.client).toEqual({
      id: 'client-1',
      name: 'Eliggi Producciones',
    });
  });
});
