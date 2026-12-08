import { deriveLotState } from '../../lot/domain/lot-state';
import type { LaborKind } from '../../labor-type/domain/labor-kind';
import { FarmNotFoundError, InvalidInputError } from './errors';
import type {
  ClientDashboardActivityItem,
  ClientDashboardCropBreakdown,
  ClientDashboardFarm,
  ClientDashboardFilters,
  ClientDashboardLaborProgress,
  ClientDashboardLot,
  ClientDashboardOutput,
  ClientDashboardSourceApprovedReport,
  ClientDashboardSourceData,
  ClientDashboardSourceLot,
  ClientDashboardSourceRecipe,
  ClientDashboardSourceTask,
  ClientDashboardStateCounts,
  ClientDashboardStockItem,
  ClientDashboardTodayTask,
  ClientDashboardWeeklyPoint,
} from './client-dashboard.types';

const TRACKED_LABORS: ReadonlyArray<{
  kind: Exclude<LaborKind, 'OTRO'>;
  label: string;
}> = [
  { kind: 'SIEMBRA', label: 'Siembra' },
  { kind: 'PULVERIZACION', label: 'Pulverización' },
  { kind: 'FERTILIZACION', label: 'Fertilización' },
  { kind: 'COSECHA', label: 'Cosecha' },
];

const WEEKLY_WINDOW_COUNT = 8;
const WEEKLY_FILTERED_MAX_COUNT = 16;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

function parseIsoDateFilter(
  value: string | null,
  fieldName: 'from' | 'to',
): Date | null {
  if (value === null) {
    return null;
  }

  const match = ISO_DATE_RE.exec(value);
  if (!match) {
    throw new InvalidInputError(
      `Invalid ${fieldName} date. Expected YYYY-MM-DD`,
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    throw new InvalidInputError(
      `Invalid ${fieldName} date. Expected YYYY-MM-DD`,
    );
  }

  return parsed;
}

function roundTo1(value: number): number {
  return Math.round(value * 10) / 10;
}

function roundTo2(value: number): number {
  return Math.round(value * 100) / 100;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function startOfLocalWeek(date: Date): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const mondayOffset = (result.getDay() + 6) % 7;
  result.setDate(result.getDate() - mondayOffset);
  return result;
}

function normalizeOptionalFilter(value?: string): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function computeYieldKgPerHa(
  harvestedKg: number,
  hectares: number,
): number | null {
  if (!Number.isFinite(harvestedKg) || !Number.isFinite(hectares)) {
    return null;
  }
  if (harvestedKg <= 0 || hectares <= 0) {
    return null;
  }

  return roundTo1(harvestedKg / hectares);
}

/**
 * Resolves the effective crop and campaign for a lot without overwriting explicit
 * lot metadata: lot field first, then the latest approved SIEMBRA/COSECHA report,
 * then the latest active recipe (for crop only).
 */
export function resolveLotCropAndCampaign(
  lot: Pick<ClientDashboardSourceLot, 'crop' | 'campaign'>,
  approvedReportsForLot: readonly ClientDashboardSourceApprovedReport[],
  activeRecipesForLot: readonly ClientDashboardSourceRecipe[],
): { crop: string | null; campaign: string | null } {
  const sortedReports = [...approvedReportsForLot].sort(
    (a, b) => b.date.getTime() - a.date.getTime(),
  );
  const sortedRecipes = [...activeRecipesForLot].sort(
    (a, b) => b.date.getTime() - a.date.getTime(),
  );

  const reportWithCrop = sortedReports.find(
    (report) =>
      (report.laborKind === 'SIEMBRA' || report.laborKind === 'COSECHA') &&
      Boolean(report.crop && report.crop.trim().length > 0),
  );
  const fallbackReportWithCrop =
    reportWithCrop ??
    sortedReports.find((report) => Boolean(report.crop && report.crop.trim().length > 0));
  const recipeWithCrop = sortedRecipes.find(
    (recipe) => Boolean(recipe.crop && recipe.crop.trim().length > 0),
  );

  const crop =
    lot.crop?.trim() ||
    fallbackReportWithCrop?.crop?.trim() ||
    recipeWithCrop?.crop?.trim() ||
    null;

  const reportWithCampaign = sortedReports.find(
    (report) => Boolean(report.campaign && report.campaign.trim().length > 0),
  );
  const campaign =
    lot.campaign?.trim() || reportWithCampaign?.campaign?.trim() || null;

  return { crop, campaign };
}

export function collectAvailableCampaigns(
  lots: readonly ClientDashboardSourceLot[],
  approvedReports: readonly ClientDashboardSourceApprovedReport[],
): string[] {
  const campaigns = new Set<string>();

  for (const lot of lots) {
    const value = lot.campaign?.trim();
    if (value) campaigns.add(value);
  }
  for (const report of approvedReports) {
    const value = report.campaign?.trim();
    if (value) campaigns.add(value);
  }

  return Array.from(campaigns).sort((a, b) => b.localeCompare(a, 'es'));
}

function isTaskForTodayOrInProgress(
  task: ClientDashboardSourceTask,
  todayKey: string,
): boolean {
  if (task.status === 'EN_PROGRESO') {
    return true;
  }

  const anchor = task.startedAt ?? task.finishedAt;
  if (!anchor) {
    return false;
  }

  return localDayKey(anchor) === todayKey;
}

export function buildClientDashboard(
  source: ClientDashboardSourceData,
  stockBalance: readonly ClientDashboardStockItem[],
  now: Date,
  filters?: ClientDashboardFilters,
): ClientDashboardOutput {
  const farmIdFilter = normalizeOptionalFilter(filters?.farmId);
  const campaignFilter = normalizeOptionalFilter(filters?.campaign);
  const fromFilter = normalizeOptionalFilter(filters?.from);
  const toFilter = normalizeOptionalFilter(filters?.to);

  const fromDate = parseIsoDateFilter(fromFilter, 'from');
  const toDate = parseIsoDateFilter(toFilter, 'to');
  if (fromFilter !== null && toFilter !== null && fromFilter > toFilter) {
    throw new InvalidInputError('from date must be before or equal to to date');
  }

  const farmById = new Map(source.farms.map((farm) => [farm.id, farm]));
  if (farmIdFilter !== null && !farmById.has(farmIdFilter)) {
    throw new FarmNotFoundError(`Farm with id ${farmIdFilter} not found`);
  }
  const allLotsById = new Map(source.lots.map((lot) => [lot.id, lot]));

  // Group unfiltered reports and recipes per lot to resolve crop/campaign cleanly.
  const allReportsByLot = new Map<string, ClientDashboardSourceApprovedReport[]>();
  for (const report of source.approvedReports) {
    const bucket = allReportsByLot.get(report.lotId);
    if (bucket) bucket.push(report);
    else allReportsByLot.set(report.lotId, [report]);
  }

  const allRecipesByLot = new Map<string, ClientDashboardSourceRecipe[]>();
  for (const recipe of source.activeRecipes) {
    const bucket = allRecipesByLot.get(recipe.lotId);
    if (bucket) bucket.push(recipe);
    else allRecipesByLot.set(recipe.lotId, [recipe]);
  }

  const resolvedLotMeta = new Map<
    string,
    { crop: string | null; campaign: string | null }
  >();
  for (const lot of source.lots) {
    resolvedLotMeta.set(
      lot.id,
      resolveLotCropAndCampaign(
        lot,
        allReportsByLot.get(lot.id) ?? [],
        allRecipesByLot.get(lot.id) ?? [],
      ),
    );
  }

  const campaigns = collectAvailableCampaigns(
    source.lots,
    source.approvedReports,
  );

  // Build unfiltered farm summaries for the farm selector.
  const farmLotsStats = new Map<string, { count: number; area: number }>();
  for (const lot of source.lots) {
    const current = farmLotsStats.get(lot.farmId) ?? { count: 0, area: 0 };
    current.count += 1;
    current.area += lot.area;
    farmLotsStats.set(lot.farmId, current);
  }

  const farms: ClientDashboardFarm[] = source.farms.map((farm) => {
    const stats = farmLotsStats.get(farm.id) ?? { count: 0, area: 0 };
    return {
      id: farm.id,
      name: farm.name,
      location: farm.location,
      surface: farm.surface,
      lotsCount: stats.count,
      totalAreaHa: roundTo1(stats.area),
    };
  });

  // Scope lots by optional farmId and campaign filters.
  const scopedLots = source.lots.filter((lot) => {
    if (farmIdFilter && lot.farmId !== farmIdFilter) {
      return false;
    }

    if (campaignFilter) {
      const meta = resolvedLotMeta.get(lot.id);
      const reports = allReportsByLot.get(lot.id) ?? [];
      const hasCampaignReport = reports.some(
        (report) =>
          (report.campaign?.trim() || meta?.campaign) === campaignFilter,
      );
      if (meta?.campaign !== campaignFilter && !hasCampaignReport) {
        return false;
      }
    }

    return true;
  });

  const scopedLotIds = new Set(scopedLots.map((lot) => lot.id));

  const scopedReports = source.approvedReports
    .filter((report) => {
      if (!scopedLotIds.has(report.lotId)) {
        return false;
      }
      if (campaignFilter) {
        const meta = resolvedLotMeta.get(report.lotId);
        const effectiveCampaign = report.campaign?.trim() || meta?.campaign;
        if (effectiveCampaign !== campaignFilter) {
          return false;
        }
      }
      if (fromFilter || toFilter) {
        const reportDay = localDayKey(report.date);
        if (fromFilter && reportDay < fromFilter) {
          return false;
        }
        if (toFilter && reportDay > toFilter) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => b.date.getTime() - a.date.getTime());

  const scopedReportsByLot = new Map<string, ClientDashboardSourceApprovedReport[]>();
  for (const report of scopedReports) {
    const bucket = scopedReportsByLot.get(report.lotId);
    if (bucket) bucket.push(report);
    else scopedReportsByLot.set(report.lotId, [report]);
  }

  const scopedTasks = source.tasks.filter((task) => scopedLotIds.has(task.lotId));

  // Build enriched lot projections + state counts.
  const lotStateCounts: ClientDashboardStateCounts = {
    libre: 0,
    sembrado: 0,
    aplicado: 0,
    cosechado: 0,
  };

  const lots: ClientDashboardLot[] = scopedLots.map((lot) => {
    const state = deriveLotState(lot.history);
    lotStateCounts[state] += 1;

    const meta = resolvedLotMeta.get(lot.id) ?? { crop: null, campaign: null };
    const lotReports = scopedReportsByLot.get(lot.id) ?? [];
    const lotRecipes = [...(allRecipesByLot.get(lot.id) ?? [])].sort(
      (a, b) => b.date.getTime() - a.date.getTime(),
    );
    const latestRecipe = lotRecipes[0] ?? null;
    const latestReport = lotReports[0] ?? null;

    let sownRawHa = 0;
    let harvestedRawHa = 0;
    let harvestedKg = 0;
    let yieldAreaDenominator = 0;

    for (const report of lotReports) {
      if (report.laborKind === 'SIEMBRA') {
        sownRawHa += report.hectares;
      }
      if (report.laborKind === 'COSECHA') {
        harvestedRawHa += report.hectares;
        if (report.harvestedKg !== null && report.harvestedKg > 0) {
          harvestedKg += report.harvestedKg;
          yieldAreaDenominator += report.hectares;
        }
      }
    }

    const sownHectares = roundTo1(Math.min(lot.area, sownRawHa));
    const harvestedHectares = roundTo1(Math.min(lot.area, harvestedRawHa));
    const totalHarvestedKg = roundTo1(harvestedKg);

    return {
      id: lot.id,
      farmId: lot.farmId,
      farmName: farmById.get(lot.farmId)?.name ?? '',
      name: lot.name,
      coords: lot.coords,
      polygon: lot.polygon,
      area: lot.area,
      active: lot.active,
      state,
      crop: meta.crop,
      campaign: meta.campaign,
      sownHectares,
      harvestedHectares,
      harvestedKg: totalHarvestedKg,
      yieldKgPerHa: computeYieldKgPerHa(
        totalHarvestedKg,
        yieldAreaDenominator > 0 ? yieldAreaDenominator : harvestedHectares,
      ),
      reportsCount: lotReports.length,
      lastActivityDate: latestReport ? latestReport.date.toISOString() : null,
      lastLaborName: latestReport ? latestReport.laborTypeName : null,
      activeRecipe: latestRecipe
        ? {
            id: latestRecipe.id,
            date: latestRecipe.date.toISOString(),
            crop: latestRecipe.crop,
            pest: latestRecipe.pest,
            sprayVolume: latestRecipe.sprayVolume,
            sprayVolumeUnit: latestRecipe.sprayVolumeUnit,
            reapplicationDate: latestRecipe.reapplicationDate
              ? latestRecipe.reapplicationDate.toISOString()
              : null,
            items: latestRecipe.items,
          }
        : null,
    };
  });

  const totalSurfaceHa = roundTo1(
    lots.reduce((sum, lot) => sum + lot.area, 0),
  );

  // Labor progress across the four agronomic labor kinds.
  const laborProgress: ClientDashboardLaborProgress[] = TRACKED_LABORS.map(
    ({ kind, label }) => {
      let workedHectares = 0;
      let reportsCount = 0;
      const perLotRaw = new Map<string, number>();

      for (const report of scopedReports) {
        if (report.laborKind !== kind) continue;
        reportsCount += 1;
        workedHectares += report.hectares;
        perLotRaw.set(
          report.lotId,
          (perLotRaw.get(report.lotId) ?? 0) + report.hectares,
        );
      }

      let coveredHectares = 0;
      for (const [lotId, ha] of perLotRaw.entries()) {
        const lotArea = allLotsById.get(lotId)?.area ?? ha;
        coveredHectares += Math.min(lotArea, ha);
      }

      const roundedCovered = roundTo1(coveredHectares);
      const coveragePct =
        totalSurfaceHa > 0
          ? Math.min(100, Math.round((roundedCovered / totalSurfaceHa) * 100))
          : 0;

      return {
        kind,
        label,
        workedHectares: roundTo1(workedHectares),
        coveredHectares: roundedCovered,
        coveragePct,
        reportsCount,
      };
    },
  );

  // Crop breakdown aggregated case-insensitively.
  const cropMap = new Map<
    string,
    {
      crop: string;
      lotsCount: number;
      totalAreaHa: number;
      sownHectares: number;
      harvestedHectares: number;
      harvestedKg: number;
      yieldAreaDenominator: number;
    }
  >();

  for (const lot of lots) {
    if (!lot.crop) continue;
    const key = lot.crop.trim().toLowerCase();
    const existing = cropMap.get(key) ?? {
      crop: lot.crop.trim(),
      lotsCount: 0,
      totalAreaHa: 0,
      sownHectares: 0,
      harvestedHectares: 0,
      harvestedKg: 0,
      yieldAreaDenominator: 0,
    };

    existing.lotsCount += 1;
    existing.totalAreaHa += lot.area;
    existing.sownHectares += lot.sownHectares;
    existing.harvestedHectares += lot.harvestedHectares;
    existing.harvestedKg += lot.harvestedKg;

    const lotReports = scopedReportsByLot.get(lot.id) ?? [];
    for (const report of lotReports) {
      if (
        report.laborKind === 'COSECHA' &&
        report.harvestedKg !== null &&
        report.harvestedKg > 0
      ) {
        existing.yieldAreaDenominator += report.hectares;
      }
    }

    cropMap.set(key, existing);
  }

  const cropBreakdown: ClientDashboardCropBreakdown[] = Array.from(
    cropMap.values(),
  )
    .map((entry) => ({
      crop: entry.crop,
      lotsCount: entry.lotsCount,
      totalAreaHa: roundTo1(entry.totalAreaHa),
      sownHectares: roundTo1(entry.sownHectares),
      harvestedHectares: roundTo1(entry.harvestedHectares),
      harvestedKg: roundTo1(entry.harvestedKg),
      avgYieldKgPerHa: computeYieldKgPerHa(
        entry.harvestedKg,
        entry.yieldAreaDenominator,
      ),
    }))
    .sort((a, b) => b.totalAreaHa - a.totalAreaHa);

  // Weekly activity for the last 8 Monday-start weeks ending on `now`'s week,
  // or anchored to the active `from` / `to` filter window (up to 16 weeks).
  const currentWeekStart = startOfLocalWeek(toDate ?? now);
  let weekCount = WEEKLY_WINDOW_COUNT;
  if (fromDate) {
    const startWeekStart = startOfLocalWeek(fromDate);
    const utcEnd = Date.UTC(
      currentWeekStart.getFullYear(),
      currentWeekStart.getMonth(),
      currentWeekStart.getDate(),
    );
    const utcStart = Date.UTC(
      startWeekStart.getFullYear(),
      startWeekStart.getMonth(),
      startWeekStart.getDate(),
    );
    const diffWeeks = Math.round((utcEnd - utcStart) / MS_PER_WEEK);
    weekCount = Math.min(WEEKLY_FILTERED_MAX_COUNT, Math.max(1, diffWeeks + 1));
  }

  const weekBuckets: Array<{
    key: string;
    label: string;
    hectares: number;
    harvestedKg: number;
    reportsCount: number;
  }> = [];
  const weekBucketMap = new Map<string, (typeof weekBuckets)[number]>();

  for (let offset = weekCount - 1; offset >= 0; offset -= 1) {
    const start = new Date(
      currentWeekStart.getFullYear(),
      currentWeekStart.getMonth(),
      currentWeekStart.getDate() - offset * 7,
    );
    const key = localDayKey(start);
    const label = `${pad2(start.getDate())}/${pad2(start.getMonth() + 1)}`;
    const bucket = {
      key,
      label,
      hectares: 0,
      harvestedKg: 0,
      reportsCount: 0,
    };
    weekBuckets.push(bucket);
    weekBucketMap.set(key, bucket);
  }

  for (const report of scopedReports) {
    const bucketKey = localDayKey(startOfLocalWeek(report.date));
    const bucket = weekBucketMap.get(bucketKey);
    if (!bucket) continue;
    bucket.hectares += report.hectares;
    bucket.harvestedKg += report.harvestedKg ?? 0;
    bucket.reportsCount += 1;
  }

  const weeklyActivity: ClientDashboardWeeklyPoint[] = weekBuckets.map(
    (bucket) => ({
      weekStart: bucket.key,
      label: bucket.label,
      hectares: roundTo1(bucket.hectares),
      harvestedKg: roundTo1(bucket.harvestedKg),
      reportsCount: bucket.reportsCount,
    }),
  );

  // Today's tasks (plus active EN_PROGRESO tasks).
  const todayKey = localDayKey(now);
  const todayTasks: ClientDashboardTodayTask[] = scopedTasks
    .filter((task) => isTaskForTodayOrInProgress(task, todayKey))
    .sort((a, b) => {
      const aTime = (a.startedAt ?? a.finishedAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bTime = (b.startedAt ?? b.finishedAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return aTime - bTime || a.id.localeCompare(b.id);
    })
    .map((task) => ({
      id: task.id,
      lotId: task.lotId,
      lotName: task.lotName,
      farmName: task.farmName,
      laborTypeName: task.laborTypeName,
      laborKind: task.laborKind,
      status: task.status,
      prescriptionStatus: task.prescriptionStatus,
      startedAt: task.startedAt ? task.startedAt.toISOString() : null,
      finishedAt: task.finishedAt ? task.finishedAt.toISOString() : null,
    }));

  // Approved daily report activity feed.
  const recentActivities: ClientDashboardActivityItem[] = scopedReports.map(
    (report) => {
      const lotMeta = resolvedLotMeta.get(report.lotId);
      const effectiveCrop = report.crop?.trim() || lotMeta?.crop || null;
      const effectiveCampaign =
        report.campaign?.trim() || lotMeta?.campaign || null;
      const harvestedKg =
        report.harvestedKg !== null ? roundTo1(report.harvestedKg) : null;

      return {
        id: report.id,
        lotId: report.lotId,
        lotName: report.lotName,
        farmId: report.farmId,
        farmName: report.farmName,
        companyName: report.companyName,
        laborTypeName: report.laborTypeName,
        laborKind: report.laborKind,
        date: report.date.toISOString(),
        hectares: roundTo1(report.hectares),
        hours: roundTo1(report.hours),
        crop: effectiveCrop,
        campaign: effectiveCampaign,
        harvestedKg,
        yieldKgPerHa:
          harvestedKg !== null
            ? computeYieldKgPerHa(harvestedKg, report.hectares)
            : null,
        items: report.items,
        photos: [...report.photos]
          .sort((a, b) => a.orderIndex - b.orderIndex)
          .map((photo) => ({
            id: photo.id,
            url: photo.localPath,
            orderIndex: photo.orderIndex,
          })),
      };
    },
  );

  // Summary metrics.
  const siembraProgress = laborProgress.find((l) => l.kind === 'SIEMBRA');
  const pulvProgress = laborProgress.find((l) => l.kind === 'PULVERIZACION');
  const fertProgress = laborProgress.find((l) => l.kind === 'FERTILIZACION');
  const cosechaProgress = laborProgress.find((l) => l.kind === 'COSECHA');

  let totalHarvestedKg = 0;
  let totalHarvestedYieldDenominator = 0;
  for (const report of scopedReports) {
    if (
      report.laborKind === 'COSECHA' &&
      report.harvestedKg !== null &&
      report.harvestedKg > 0
    ) {
      totalHarvestedKg += report.harvestedKg;
      totalHarvestedYieldDenominator += report.hectares;
    }
  }

  const scopedReceptions = source.receptions.filter((reception) => {
    if (!fromFilter && !toFilter) {
      return true;
    }
    const recDay = localDayKey(reception.date);
    if (fromFilter && recDay < fromFilter) {
      return false;
    }
    if (toFilter && recDay > toFilter) {
      return false;
    }
    return true;
  });

  const pendingReceptionsCount = scopedReceptions.filter(
    (reception) => reception.status === 'PENDIENTE_VALIDACION',
  ).length;
  const validatedReceptionsCount = scopedReceptions.filter(
    (reception) => reception.status === 'VALIDADA',
  ).length;

  return {
    client: source.client,
    appliedFilters: {
      farmId: farmIdFilter,
      campaign: campaignFilter,
      from: fromFilter,
      to: toFilter,
    },
    farms,
    campaigns,
    summary: {
      totalFarms: farms.length,
      totalLots: lots.length,
      activeLots: lots.filter((lot) => lot.active).length,
      totalSurfaceHa,
      sownHectares: siembraProgress?.coveredHectares ?? 0,
      appliedHectares: roundTo1(
        (pulvProgress?.workedHectares ?? 0) +
          (fertProgress?.workedHectares ?? 0),
      ),
      harvestedHectares: cosechaProgress?.coveredHectares ?? 0,
      totalHarvestedKg: roundTo1(totalHarvestedKg),
      avgYieldKgPerHa: computeYieldKgPerHa(
        totalHarvestedKg,
        totalHarvestedYieldDenominator,
      ),
      approvedReportsCount: recentActivities.length,
      todayTasksCount: todayTasks.length,
      inProgressTasksCount: todayTasks.filter(
        (task) => task.status === 'EN_PROGRESO',
      ).length,
      lowOrMissingInputsCount: stockBalance.filter(
        (item) => item.status === 'FALTANTE',
      ).length,
      pendingReceptionsCount,
    },
    lotStateCounts,
    lots,
    cropBreakdown,
    laborProgress,
    weeklyActivity,
    todayTasks,
    recentActivities,
    stockBalance: stockBalance.map((item) => ({
      ...item,
      receivedQuantity: roundTo2(item.receivedQuantity),
      consumedQuantity: roundTo2(item.consumedQuantity),
      availableQuantity: roundTo2(item.availableQuantity),
      plannedQuantity: roundTo2(item.plannedQuantity),
      netVsPlanned: roundTo2(item.netVsPlanned),
    })),
    receptions: {
      pendingCount: pendingReceptionsCount,
      validatedCount: validatedReceptionsCount,
      recent: scopedReceptions.slice(0, 10).map((reception) => ({
        id: reception.id,
        date: reception.date.toISOString(),
        status: reception.status,
        itemsCount: reception.itemsCount,
      })),
    },
  };
}
