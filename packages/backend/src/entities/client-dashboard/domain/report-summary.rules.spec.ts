import type { ClientDashboardOutput } from './client-dashboard.types';
import {
  buildFallbackReportSummary,
  buildReportSummaryPrompt,
  parseAiReportSummary,
} from './report-summary.rules';

function sampleDashboard(
  overrides?: Partial<ClientDashboardOutput>,
): ClientDashboardOutput {
  return {
    client: { id: 'client-1', name: 'Eliggi Producciones' },
    appliedFilters: { farmId: null, campaign: null, from: null, to: null },
    farms: [
      {
        id: 'farm-1',
        name: 'Estancia Eliggi',
        location: null,
        surface: 378,
        lotsCount: 2,
        totalAreaHa: 184,
      },
    ],
    campaigns: ['2025/2026'],
    summary: {
      totalFarms: 1,
      totalLots: 2,
      activeLots: 2,
      totalSurfaceHa: 184,
      sownHectares: 184,
      appliedHectares: 96,
      harvestedHectares: 88,
      totalHarvestedKg: 343200,
      avgYieldKgPerHa: 3900,
      approvedReportsCount: 4,
      todayTasksCount: 2,
      inProgressTasksCount: 1,
      lowOrMissingInputsCount: 1,
      pendingReceptionsCount: 1,
    },
    lotStateCounts: { libre: 0, sembrado: 0, aplicado: 1, cosechado: 1 },
    lots: [
      {
        id: 'lot-1',
        farmId: 'farm-1',
        farmName: 'Estancia Eliggi',
        name: 'Lote N°1',
        coords: null,
        polygon: null,
        area: 96,
        active: true,
        state: 'aplicado',
        crop: 'Soja',
        campaign: '2025/2026',
        sownHectares: 96,
        harvestedHectares: 0,
        harvestedKg: 0,
        yieldKgPerHa: null,
        reportsCount: 2,
        lastActivityDate: '2026-12-01T00:00:00.000Z',
        lastLaborName: 'Pulverización',
        activeRecipe: {
          id: 'rec-1',
          date: '2026-11-30T00:00:00.000Z',
          crop: 'Soja',
          pest: 'Malezas',
          sprayVolume: 100,
          sprayVolumeUnit: 'L/ha',
          reapplicationDate: '2026-12-05T08:00:00.000Z',
          items: [],
        },
      },
    ],
    cropBreakdown: [
      {
        crop: 'Soja',
        lotsCount: 2,
        totalAreaHa: 184,
        sownHectares: 184,
        harvestedHectares: 88,
        harvestedKg: 343200,
        avgYieldKgPerHa: 3900,
      },
    ],
    laborProgress: [
      {
        kind: 'SIEMBRA',
        label: 'Siembra',
        workedHectares: 184,
        coveredHectares: 184,
        coveragePct: 100,
        reportsCount: 2,
      },
    ],
    weeklyActivity: [],
    todayTasks: [],
    recentActivities: [
      {
        id: 'rep-1',
        lotId: 'lot-1',
        lotName: 'Lote N°1',
        farmId: 'farm-1',
        farmName: 'Estancia Eliggi',
        companyName: 'Eliggi',
        laborTypeName: 'Cosecha',
        laborKind: 'COSECHA',
        date: '2026-12-02T00:00:00.000Z',
        hectares: 88,
        hours: 8,
        crop: 'Soja',
        campaign: '2025/2026',
        harvestedKg: 343200,
        yieldKgPerHa: 3900,
        items: [],
        photos: [],
      },
    ],
    stockBalance: [
      {
        inputId: 'in-1',
        inputName: 'Glifosato 48%',
        unit: 'L',
        receivedQuantity: 200,
        consumedQuantity: 100,
        availableQuantity: 150,
        plannedQuantity: 280,
        netVsPlanned: -130,
        status: 'FALTANTE',
      },
    ],
    receptions: {
      pendingCount: 1,
      validatedCount: 2,
      recent: [],
    },
    ...overrides,
  };
}

describe('report-summary domain rules', () => {
  it('builds a producer-focused prompt without internal administrative counts', () => {
    const prompt = buildReportSummaryPrompt(sampleDashboard(), {
      periodLabel: 'Diciembre de 2026',
      selectedMetrics: ['crop-breakdown', 'stock-balance'],
    });

    expect(prompt).toContain('Diciembre de 2026');
    expect(prompt).toContain('Glifosato 48%');
    expect(prompt).toContain('2026-12-05');
    expect(prompt).toContain('"topHarvestedLots"');
    expect(prompt).toContain('"missingStockToReplenish"');
    expect(prompt).not.toContain('validatedReceptionsCount');
    expect(prompt).not.toContain('approvedReportsCount');
  });

  it('parses fenced JSON from Gemini and strips markdown formatting', () => {
    const parsed = parseAiReportSummary(
      '```json\n{"summaryParagraph":"**Resumen** de campaña en curso.","keyHighlights":["* Soja al 100%","Rinde de 39 qq/ha"],"attentionItems":["Reponer `Glifosato`"]}\n```',
      'gemini-2.5-flash',
    );

    expect(parsed).toEqual({
      source: 'ai',
      model: 'gemini-2.5-flash',
      summaryParagraph: 'Resumen de campaña en curso.',
      keyHighlights: ['Soja al 100%', 'Rinde de 39 qq/ha'],
      attentionItems: ['Reponer Glifosato'],
    });
  });

  it('returns null when AI output is invalid JSON or lacks summaryParagraph', () => {
    expect(parseAiReportSummary('not json at all', 'gemini-2.5-flash')).toBeNull();
    expect(
      parseAiReportSummary('{"keyHighlights":["ok"]}', 'gemini-2.5-flash'),
    ).toBeNull();
    expect(
      parseAiReportSummary('{"summaryParagraph":"   "}', 'gemini-2.5-flash'),
    ).toBeNull();
  });

  it('builds deterministic producer-focused fallback summary without reception clutter', () => {
    const fallback = buildFallbackReportSummary(sampleDashboard(), {
      periodLabel: 'Diciembre de 2026',
      now: new Date(2026, 11, 3, 12, 0, 0),
    });

    expect(fallback.source).toBe('fallback');
    expect(fallback.model).toBeNull();
    expect(fallback.summaryParagraph).toContain('Diciembre de 2026');
    expect(fallback.summaryParagraph).toContain('343.2 tn');
    expect(fallback.summaryParagraph).toContain('39 qq/ha');
    expect(fallback.keyHighlights.join(' ')).toContain('Soja');
    expect(fallback.keyHighlights.join(' ')).not.toContain('remitos');
    expect(fallback.keyHighlights.join(' ')).not.toContain('recepciones');
    expect(fallback.attentionItems.join(' ')).toContain('Glifosato 48%');
    expect(fallback.attentionItems.join(' ')).toContain('Lote N°1');
    expect(fallback.attentionItems.join(' ')).toContain('por cosechar');
  });

  it('builds a clean fallback message when zero reports exist in the period', () => {
    const empty = sampleDashboard({
      summary: {
        totalFarms: 1,
        totalLots: 2,
        activeLots: 2,
        totalSurfaceHa: 184,
        sownHectares: 0,
        appliedHectares: 0,
        harvestedHectares: 0,
        totalHarvestedKg: 0,
        avgYieldKgPerHa: null,
        approvedReportsCount: 0,
        todayTasksCount: 0,
        inProgressTasksCount: 0,
        lowOrMissingInputsCount: 0,
        pendingReceptionsCount: 0,
      },
      stockBalance: [],
      lots: [],
      receptions: { pendingCount: 0, validatedCount: 0, recent: [] },
    });

    const fallback = buildFallbackReportSummary(empty, {
      periodLabel: 'Enero 2026',
      now: new Date(2026, 11, 3),
    });

    expect(fallback.summaryParagraph).toContain('no se registraron labores de campo');
    expect(fallback.attentionItems[0]).toContain('Sin faltantes de insumos');
  });
});
