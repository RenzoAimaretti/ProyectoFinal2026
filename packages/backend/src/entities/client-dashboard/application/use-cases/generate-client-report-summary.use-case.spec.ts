import type { ClientDashboardOutput } from '../../domain/client-dashboard.types';
import type {
  ClientDashboardClockPort,
  ClientReportSummaryGeneratorPort,
} from '../client-dashboard.ports';
import { GenerateClientReportSummaryUseCase } from './generate-client-report-summary.use-case';
import type { GetClientDashboardUseCase } from './get-client-dashboard.use-case';

const sampleDashboard: ClientDashboardOutput = {
  client: { id: 'client-1', name: 'Eliggi Producciones' },
  appliedFilters: { farmId: null, campaign: null, from: null, to: null },
  farms: [],
  campaigns: ['2025/2026'],
  summary: {
    totalFarms: 1,
    totalLots: 1,
    activeLots: 1,
    totalSurfaceHa: 100,
    sownHectares: 100,
    appliedHectares: 100,
    harvestedHectares: 80,
    totalHarvestedKg: 320000,
    avgYieldKgPerHa: 4000,
    approvedReportsCount: 3,
    todayTasksCount: 0,
    inProgressTasksCount: 0,
    lowOrMissingInputsCount: 0,
    pendingReceptionsCount: 0,
  },
  lotStateCounts: { libre: 0, sembrado: 0, aplicado: 0, cosechado: 1 },
  lots: [],
  cropBreakdown: [
    {
      crop: 'Soja',
      lotsCount: 1,
      totalAreaHa: 100,
      sownHectares: 100,
      harvestedHectares: 80,
      harvestedKg: 320000,
      avgYieldKgPerHa: 4000,
    },
  ],
  laborProgress: [],
  weeklyActivity: [],
  todayTasks: [],
  recentActivities: [],
  stockBalance: [],
  receptions: { pendingCount: 0, validatedCount: 1, recent: [] },
};

describe('GenerateClientReportSummaryUseCase', () => {
  let getClientDashboard: jest.Mocked<GetClientDashboardUseCase>;
  let summaryGenerator: jest.Mocked<ClientReportSummaryGeneratorPort>;
  let clock: jest.Mocked<ClientDashboardClockPort>;
  let useCase: GenerateClientReportSummaryUseCase;

  beforeEach(() => {
    getClientDashboard = {
      execute: jest.fn().mockResolvedValue(sampleDashboard),
    } as unknown as jest.Mocked<GetClientDashboardUseCase>;
    summaryGenerator = {
      generate: jest.fn(),
    };
    clock = {
      now: jest.fn().mockReturnValue(new Date(2026, 11, 3, 12, 0, 0)),
    };
    useCase = new GenerateClientReportSummaryUseCase(
      getClientDashboard,
      summaryGenerator,
      clock,
    );
  });

  it('returns parsed AI summary when outbound generator succeeds with valid JSON', async () => {
    summaryGenerator.generate.mockResolvedValue({
      model: 'gemini-2.5-flash',
      rawText: JSON.stringify({
        summaryParagraph: 'Campaña con buen rinde promedio de soja.',
        keyHighlights: ['320 tn cosechadas'],
        attentionItems: ['Completar las 20 ha restantes'],
      }),
    });

    const result = await useCase.execute(
      { userId: 'user-1', tenantId: 'tenant-1' },
      {
        farmId: 'farm-1',
        from: '2026-12-01',
        to: '2026-12-31',
        periodLabel: 'Diciembre de 2026',
        selectedMetrics: ['crop-breakdown'],
      },
    );

    expect(getClientDashboard.execute).toHaveBeenCalledWith(
      { userId: 'user-1', tenantId: 'tenant-1' },
      {
        farmId: 'farm-1',
        campaign: undefined,
        from: '2026-12-01',
        to: '2026-12-31',
      },
    );
    expect(result).toEqual({
      source: 'ai',
      model: 'gemini-2.5-flash',
      summaryParagraph: 'Campaña con buen rinde promedio de soja.',
      keyHighlights: ['320 tn cosechadas'],
      attentionItems: ['Completar las 20 ha restantes'],
    });
  });

  it('falls back to deterministic rules when AI returns null, invalid JSON or rejects', async () => {
    const scope = { userId: 'user-1', tenantId: 'tenant-1' };
    summaryGenerator.generate.mockResolvedValueOnce(null);
    const r1 = await useCase.execute(scope, { periodLabel: 'Diciembre 2026' });
    expect(r1.source).toBe('fallback');
    expect(r1.summaryParagraph).toContain('Diciembre 2026');

    summaryGenerator.generate.mockResolvedValueOnce({
      model: 'gemini-2.5-flash',
      rawText: 'invalid-json',
    });
    const r2 = await useCase.execute(scope);
    expect(r2.source).toBe('fallback');

    summaryGenerator.generate.mockRejectedValueOnce(new Error('network timeout'));
    const r3 = await useCase.execute(scope);
    expect(r3.source).toBe('fallback');
  });
});
