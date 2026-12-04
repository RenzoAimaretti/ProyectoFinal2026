import 'reflect-metadata';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ROLES_KEY } from '../../../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../../../auth/guards/roles.guard';
import { GenerateClientReportSummaryUseCase } from '../../application/use-cases/generate-client-report-summary.use-case';
import { GetClientDashboardUseCase } from '../../application/use-cases/get-client-dashboard.use-case';
import {
  ClientNotLinkedError,
  FarmNotFoundError,
  InvalidInputError,
} from '../../domain/errors';
import { ClientDashboardController } from './client-dashboard.controller';

describe('ClientDashboardController', () => {
  let controller: ClientDashboardController;
  let getClientDashboard: jest.Mocked<GetClientDashboardUseCase>;
  let generateReportSummary: jest.Mocked<GenerateClientReportSummaryUseCase>;

  beforeEach(() => {
    getClientDashboard = {
      execute: jest.fn(),
    } as unknown as jest.Mocked<GetClientDashboardUseCase>;
    generateReportSummary = {
      execute: jest.fn(),
    } as unknown as jest.Mocked<GenerateClientReportSummaryUseCase>;
    controller = new ClientDashboardController(
      getClientDashboard,
      generateReportSummary,
    );
  });

  it('protects GET /clients/me/dashboard with JwtAuthGuard, RolesGuard and PRODUCTOR role', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      ClientDashboardController.prototype.findMine,
    ) as Array<new (...args: never[]) => unknown> | undefined;
    const roles = Reflect.getMetadata(
      ROLES_KEY,
      ClientDashboardController.prototype.findMine,
    ) as string[] | undefined;

    expect(guards).toContain(JwtAuthGuard);
    expect(guards).toContain(RolesGuard);
    expect(roles).toEqual(['PRODUCTOR']);
  });

  it('delegates req.user scope and optional filters to GetClientDashboardUseCase', async () => {
    const mockOutput = { client: { id: 'client-1', name: 'Eliggi' } };
    getClientDashboard.execute.mockResolvedValue(mockOutput as never);

    await expect(
      controller.findMine(
        { user: { id: 'user-1', role: 'PRODUCTOR', tenantId: 'tenant-1' } },
        'farm-1',
        '2025/2026',
        '2026-09-01',
        '2026-09-30',
      ),
    ).resolves.toEqual(mockOutput);

    expect(getClientDashboard.execute).toHaveBeenCalledWith(
      { userId: 'user-1', tenantId: 'tenant-1' },
      {
        farmId: 'farm-1',
        campaign: '2025/2026',
        from: '2026-09-01',
        to: '2026-09-30',
      },
    );
  });

  it('translates ClientNotLinkedError to 404 NotFoundException', async () => {
    getClientDashboard.execute.mockRejectedValue(
      new ClientNotLinkedError('No linked client'),
    );

    await expect(
      controller.findMine({
        user: { id: 'user-1', role: 'PRODUCTOR', tenantId: 'tenant-1' },
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('translates FarmNotFoundError to 404 NotFoundException', async () => {
    getClientDashboard.execute.mockRejectedValue(
      new FarmNotFoundError('Farm with id farm-foreign not found'),
    );

    await expect(
      controller.findMine(
        { user: { id: 'user-1', role: 'PRODUCTOR', tenantId: 'tenant-1' } },
        'farm-foreign',
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('translates InvalidInputError to 400 BadRequestException', async () => {
    getClientDashboard.execute.mockRejectedValue(
      new InvalidInputError('userId is required'),
    );

    await expect(
      controller.findMine({
        user: { id: '', role: 'PRODUCTOR', tenantId: 'tenant-1' },
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('protects GET /clients/me/dashboard/report-summary and forwards parsed params', async () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      ClientDashboardController.prototype.getReportSummary,
    ) as Array<new (...args: never[]) => unknown> | undefined;
    const roles = Reflect.getMetadata(
      ROLES_KEY,
      ClientDashboardController.prototype.getReportSummary,
    ) as string[] | undefined;

    expect(guards).toContain(JwtAuthGuard);
    expect(guards).toContain(RolesGuard);
    expect(roles).toEqual(['PRODUCTOR']);

    const mockSummary = {
      source: 'ai' as const,
      model: 'gemini-2.5-flash',
      summaryParagraph: 'Resumen',
      keyHighlights: ['H1'],
      attentionItems: ['A1'],
    };
    generateReportSummary.execute.mockResolvedValue(mockSummary);

    await expect(
      controller.getReportSummary(
        { user: { id: 'user-1', role: 'PRODUCTOR', tenantId: 'tenant-1' } },
        'farm-1',
        '2025/2026',
        '2026-12-01',
        '2026-12-31',
        'Diciembre de 2026',
        'crop-breakdown, stock-balance',
      ),
    ).resolves.toEqual(mockSummary);

    expect(generateReportSummary.execute).toHaveBeenCalledWith(
      { userId: 'user-1', tenantId: 'tenant-1' },
      {
        farmId: 'farm-1',
        campaign: '2025/2026',
        from: '2026-12-01',
        to: '2026-12-31',
        periodLabel: 'Diciembre de 2026',
        selectedMetrics: ['crop-breakdown', 'stock-balance'],
      },
    );
  });

  it('translates InvalidInputError on report-summary to 400 BadRequestException', async () => {
    generateReportSummary.execute.mockRejectedValue(
      new InvalidInputError('Invalid from date'),
    );

    await expect(
      controller.getReportSummary({
        user: { id: 'user-1', role: 'PRODUCTOR', tenantId: 'tenant-1' },
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
