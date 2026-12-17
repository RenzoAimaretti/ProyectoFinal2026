import {
  buildClientDashboard,
  collectAvailableCampaigns,
  computeYieldKgPerHa,
  resolveLotCropAndCampaign,
} from './client-dashboard.rules';
import { FarmNotFoundError, InvalidInputError } from './errors';
import type {
  ClientDashboardSourceData,
  ClientDashboardStockItem,
} from './client-dashboard.types';

const now = new Date(2026, 8, 10, 14, 0, 0); // 2026-09-10 (Thursday)

function baseSource(): ClientDashboardSourceData {
  return {
    client: { id: 'client-1', name: 'Eliggi Producciones' },
    farms: [
      { id: 'farm-1', name: 'Agro-Sur', location: 'Venado Tuerto', surface: 200 },
      { id: 'farm-2', name: 'Campo Verde', location: 'Rufino', surface: 100 },
    ],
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
        history: {
          labors: [
            { kind: 'SIEMBRA', occurredAt: new Date(2026, 8, 1, 8, 0, 0) },
            { kind: 'COSECHA', occurredAt: new Date(2026, 8, 9, 10, 0, 0) },
          ],
          recipes: [],
        },
      },
      {
        id: 'lot-2',
        farmId: 'farm-1',
        name: 'Lote 2',
        coords: null,
        polygon: null,
        area: 100,
        crop: null,
        campaign: null,
        active: true,
        history: {
          labors: [{ kind: 'SIEMBRA', occurredAt: new Date(2026, 8, 5, 8, 0, 0) }],
          recipes: [{ occurredAt: new Date(2026, 8, 7, 9, 0, 0) }],
        },
      },
      {
        id: 'lot-3',
        farmId: 'farm-2',
        name: 'Lote A',
        coords: null,
        polygon: null,
        area: 100,
        crop: 'Maíz',
        campaign: '2024/2025',
        active: false,
        history: { labors: [], recipes: [] },
      },
    ],
    approvedReports: [
      {
        id: 'rep-1',
        lotId: 'lot-1',
        lotName: 'Lote 1',
        farmId: 'farm-1',
        farmName: 'Agro-Sur',
        companyName: 'Eliggi Néstor',
        laborTypeId: 'lt-siembra',
        laborTypeName: 'Siembra',
        laborKind: 'SIEMBRA',
        date: new Date(2026, 8, 1, 8, 0, 0),
        hectares: 100,
        hours: 8,
        crop: 'Soja',
        campaign: '2025/2026',
        harvestedKg: null,
        approvedAt: new Date(2026, 8, 1, 18, 0, 0),
        items: [],
        photos: [],
      },
      {
        id: 'rep-2',
        lotId: 'lot-1',
        lotName: 'Lote 1',
        farmId: 'farm-1',
        farmName: 'Agro-Sur',
        companyName: 'Eliggi Néstor',
        laborTypeId: 'lt-cosecha',
        laborTypeName: 'Cosecha',
        laborKind: 'COSECHA',
        date: new Date(2026, 8, 9, 10, 0, 0),
        hectares: 80,
        hours: 6,
        crop: 'Soja',
        campaign: '2025/2026',
        harvestedKg: 320000,
        approvedAt: new Date(2026, 8, 9, 19, 0, 0),
        items: [],
        photos: [
          { id: 'ph-2', entityId: 'rep-2', url: '/daily-reports/rep-2/photos/ph-2/file', orderIndex: 1 },
          { id: 'ph-1', entityId: 'rep-2', url: '/daily-reports/rep-2/photos/ph-1/file', orderIndex: 0 },
        ],
      },
      {
        id: 'rep-3',
        lotId: 'lot-2',
        lotName: 'Lote 2',
        farmId: 'farm-1',
        farmName: 'Agro-Sur',
        companyName: 'Eliggi Tufoni',
        laborTypeId: 'lt-pulv',
        laborTypeName: 'Pulverización',
        laborKind: 'PULVERIZACION',
        date: new Date(2026, 8, 8, 9, 0, 0),
        hectares: 100,
        hours: 4,
        crop: 'soja',
        campaign: '2025/2026',
        harvestedKg: null,
        approvedAt: new Date(2026, 8, 8, 15, 0, 0),
        items: [
          {
            id: 'item-1',
            inputId: 'in-1',
            inputName: 'Glifosato',
            quantity: 250,
            unit: 'L',
          },
        ],
        photos: [],
      },
      {
        id: 'rep-4',
        lotId: 'lot-2',
        lotName: 'Lote 2',
        farmId: 'farm-1',
        farmName: 'Agro-Sur',
        companyName: 'Eliggi Tufoni',
        laborTypeId: 'lt-pulv',
        laborTypeName: 'Pulverización',
        laborKind: 'PULVERIZACION',
        date: new Date(2026, 8, 10, 8, 0, 0),
        hectares: 60,
        hours: 2.5,
        crop: 'soja',
        campaign: '2025/2026',
        harvestedKg: null,
        approvedAt: new Date(2026, 8, 10, 12, 0, 0),
        items: [],
        photos: [],
      },
    ],
    tasks: [
      {
        id: 'task-today',
        lotId: 'lot-2',
        lotName: 'Lote 2',
        farmId: 'farm-1',
        farmName: 'Agro-Sur',
        laborTypeName: 'Pulverización',
        laborKind: 'PULVERIZACION',
        status: 'PENDIENTE',
        prescriptionStatus: 'CON_RECETA',
        startedAt: new Date(2026, 8, 10, 16, 0, 0),
        finishedAt: null,
      },
      {
        id: 'task-in-progress',
        lotId: 'lot-1',
        lotName: 'Lote 1',
        farmId: 'farm-1',
        farmName: 'Agro-Sur',
        laborTypeName: 'Cosecha',
        laborKind: 'COSECHA',
        status: 'EN_PROGRESO',
        prescriptionStatus: 'NO_REQUIERE',
        startedAt: new Date(2026, 8, 9, 8, 0, 0),
        finishedAt: null,
      },
      {
        id: 'task-old',
        lotId: 'lot-3',
        lotName: 'Lote A',
        farmId: 'farm-2',
        farmName: 'Campo Verde',
        laborTypeName: 'Siembra',
        laborKind: 'SIEMBRA',
        status: 'FINALIZADA',
        prescriptionStatus: 'NO_REQUIERE',
        startedAt: new Date(2026, 7, 20, 8, 0, 0),
        finishedAt: new Date(2026, 7, 20, 14, 0, 0),
      },
    ],
    activeRecipes: [
      {
        id: 'rec-1',
        lotId: 'lot-2',
        date: new Date(2026, 8, 7, 9, 0, 0),
        crop: 'Soja',
        pest: 'Malezas',
        observations: null,
        sprayVolume: 120,
        sprayVolumeUnit: 'L/ha',
        reapplicationDate: new Date(2026, 8, 22, 9, 0, 0),
        items: [
          {
            id: 'ri-1',
            inputName: 'Glifosato',
            dose: 2.5,
            dosageBasis: 'POR_HECTAREA',
            unit: 'L',
          },
        ],
      },
    ],
    receptions: [
      {
        id: 'recp-1',
        date: new Date(2026, 8, 1, 9, 0, 0),
        status: 'PENDIENTE_VALIDACION',
        itemsCount: 2,
      },
      {
        id: 'recp-2',
        date: new Date(2026, 7, 25, 9, 0, 0),
        status: 'VALIDADA',
        itemsCount: 1,
      },
    ],
  };
}

const stockItems: ClientDashboardStockItem[] = [
  {
    inputId: 'in-1',
    inputName: 'Glifosato',
    unit: 'L',
    receivedQuantity: 500,
    consumedQuantity: 250,
    availableQuantity: 250,
    plannedQuantity: 300,
    netVsPlanned: -50,
    status: 'FALTANTE',
  },
];

describe('client-dashboard domain rules', () => {
  describe('computeYieldKgPerHa', () => {
    it('computes rounded kg/ha and returns null when invalid or zero', () => {
      expect(computeYieldKgPerHa(320000, 80)).toBe(4000);
      expect(computeYieldKgPerHa(10000, 3)).toBe(3333.3);
      expect(computeYieldKgPerHa(0, 80)).toBeNull();
      expect(computeYieldKgPerHa(1000, 0)).toBeNull();
      expect(computeYieldKgPerHa(Number.NaN, 10)).toBeNull();
    });
  });

  describe('resolveLotCropAndCampaign', () => {
    it('prefers lot metadata, then latest approved SIEMBRA/COSECHA report, then active recipe', () => {
      const source = baseSource();
      expect(
        resolveLotCropAndCampaign(source.lots[0], [], []),
      ).toEqual({ crop: 'Soja', campaign: '2025/2026' });

      expect(
        resolveLotCropAndCampaign(
          source.lots[1],
          source.approvedReports.filter((r) => r.lotId === 'lot-2'),
          source.activeRecipes.filter((r) => r.lotId === 'lot-2'),
        ),
      ).toEqual({ crop: 'soja', campaign: '2025/2026' });

      expect(
        resolveLotCropAndCampaign(
          { crop: null, campaign: null },
          [],
          source.activeRecipes,
        ),
      ).toEqual({ crop: 'Soja', campaign: null });
    });
  });

  describe('collectAvailableCampaigns', () => {
    it('collects distinct non-empty campaigns sorted newest first', () => {
      const source = baseSource();
      expect(
        collectAvailableCampaigns(source.lots, source.approvedReports),
      ).toEqual(['2025/2026', '2024/2025']);
    });
  });

  describe('buildClientDashboard', () => {
    it('aggregates lot states, crop breakdown, capped labor coverage, yield, weekly points and today tasks', () => {
      const output = buildClientDashboard(baseSource(), stockItems, now);

      expect(output.summary).toEqual({
        totalFarms: 2,
        totalLots: 3,
        activeLots: 2,
        totalSurfaceHa: 300,
        sownHectares: 100,
        appliedHectares: 160, // 100 + 60 raw application passes
        harvestedHectares: 80,
        totalHarvestedKg: 320000,
        avgYieldKgPerHa: 4000,
        approvedReportsCount: 4,
        todayTasksCount: 2,
        inProgressTasksCount: 1,
        lowOrMissingInputsCount: 1,
        pendingReceptionsCount: 1,
      });

      expect(output.lotStateCounts).toEqual({
        libre: 1,
        sembrado: 0,
        aplicado: 1,
        cosechado: 1,
      });

      // Pulverización on lot-2 (100 ha) had 100 + 60 ha = 160 worked, capped at 100 ha covered (33% of 300 ha).
      const pulv = output.laborProgress.find((l) => l.kind === 'PULVERIZACION');
      expect(pulv).toEqual({
        kind: 'PULVERIZACION',
        label: 'Pulverización',
        workedHectares: 160,
        coveredHectares: 100,
        coveragePct: 33,
        reportsCount: 2,
      });

      // Case-insensitive crop aggregation merges "Soja" (lot-1) and "soja" (lot-2).
      expect(output.cropBreakdown).toEqual([
        {
          crop: 'Soja',
          lotsCount: 2,
          totalAreaHa: 200,
          sownHectares: 100,
          harvestedHectares: 80,
          harvestedKg: 320000,
          avgYieldKgPerHa: 4000,
        },
        {
          crop: 'Maíz',
          lotsCount: 1,
          totalAreaHa: 100,
          sownHectares: 0,
          harvestedHectares: 0,
          harvestedKg: 0,
          avgYieldKgPerHa: null,
        },
      ]);

      expect(output.weeklyActivity).toHaveLength(8);
      const latestWeek = output.weeklyActivity[7];
      expect(latestWeek).toEqual({
        weekStart: '2026-09-07',
        label: '07/09',
        hectares: 240,
        harvestedKg: 320000,
        reportsCount: 3,
      });

      expect(output.todayTasks.map((t) => t.id)).toEqual([
        'task-in-progress',
        'task-today',
      ]);

      // Photos sorted by orderIndex asc.
      const harvestActivity = output.recentActivities.find(
        (a) => a.id === 'rep-2',
      );
      expect(harvestActivity?.yieldKgPerHa).toBe(4000);
      expect(harvestActivity?.photos).toEqual([
        { id: 'ph-1', url: '/daily-reports/rep-2/photos/ph-1/file', orderIndex: 0 },
        { id: 'ph-2', url: '/daily-reports/rep-2/photos/ph-2/file', orderIndex: 1 },
      ]);
    });

    it('filters lots and metrics by farmId and campaign while preserving farm and campaign options', () => {
      const output = buildClientDashboard(baseSource(), stockItems, now, {
        farmId: 'farm-1',
        campaign: '2025/2026',
      });

      expect(output.farms).toHaveLength(2);
      expect(output.campaigns).toEqual(['2025/2026', '2024/2025']);
      expect(output.lots.map((l) => l.id)).toEqual(['lot-1', 'lot-2']);
      expect(output.summary.totalSurfaceHa).toBe(200);
      expect(output.summary.totalHarvestedKg).toBe(320000);
    });

    it('throws FarmNotFoundError when farmId filter does not belong to the client', () => {
      expect(() =>
        buildClientDashboard(baseSource(), stockItems, now, {
          farmId: 'farm-foreign',
        }),
      ).toThrow(FarmNotFoundError);
    });

    it('filters approved reports, yields, weekly activity and receptions by from/to dates', () => {
      const output = buildClientDashboard(baseSource(), stockItems, now, {
        from: '2026-09-08',
        to: '2026-09-09',
      });

      expect(output.appliedFilters).toEqual({
        farmId: null,
        campaign: null,
        from: '2026-09-08',
        to: '2026-09-09',
      });
      // Only rep-2 (2026-09-09) and rep-3 (2026-09-08) fall inside the window.
      expect(output.recentActivities.map((a) => a.id)).toEqual([
        'rep-2',
        'rep-3',
      ]);
      expect(output.summary.approvedReportsCount).toBe(2);
      expect(output.summary.sownHectares).toBe(0);
      expect(output.summary.appliedHectares).toBe(100);
      expect(output.summary.harvestedHectares).toBe(80);
      expect(output.summary.totalHarvestedKg).toBe(320000);
      expect(output.summary.pendingReceptionsCount).toBe(0);
      expect(output.receptions.pendingCount).toBe(0);
      expect(output.receptions.validatedCount).toBe(0);
      expect(output.receptions.recent).toEqual([]);
      expect(output.weeklyActivity).toEqual([
        {
          weekStart: '2026-09-07',
          label: '07/09',
          hectares: 180,
          harvestedKg: 320000,
          reportsCount: 2,
        },
      ]);
    });

    it('throws InvalidInputError on malformed, nonexistent or inverted from/to dates', () => {
      expect(() =>
        buildClientDashboard(baseSource(), stockItems, now, {
          from: '2026-02-30',
        }),
      ).toThrow(InvalidInputError);

      expect(() =>
        buildClientDashboard(baseSource(), stockItems, now, {
          to: '09-10-2026',
        }),
      ).toThrow(InvalidInputError);

      expect(() =>
        buildClientDashboard(baseSource(), stockItems, now, {
          from: '2026-09-15',
          to: '2026-09-01',
        }),
      ).toThrow(InvalidInputError);
    });

    it('handles an empty client portfolio without errors', () => {
      const empty: ClientDashboardSourceData = {
        client: { id: 'client-1', name: 'Nuevo Cliente' },
        farms: [],
        lots: [],
        approvedReports: [],
        tasks: [],
        activeRecipes: [],
        receptions: [],
      };

      const output = buildClientDashboard(empty, [], now);

      expect(output.summary.totalLots).toBe(0);
      expect(output.summary.avgYieldKgPerHa).toBeNull();
      expect(output.weeklyActivity).toHaveLength(8);
      expect(output.cropBreakdown).toEqual([]);
      expect(output.recentActivities).toEqual([]);
    });
  });
});
