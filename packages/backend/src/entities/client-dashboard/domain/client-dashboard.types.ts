import type { LaborKind } from '../../labor-type/domain/labor-kind';
import type { GeoJsonPolygon } from '../../lot/domain/lot-polygon';
import type { LotHistory, LotState } from '../../lot/domain/lot-state';

export type ClientDashboardStockStatus = 'FALTANTE' | 'OK' | 'SOBRANTE';

export type ClientDashboardStockItem = {
  inputId: string;
  inputName: string;
  unit: string;
  receivedQuantity: number;
  consumedQuantity: number;
  availableQuantity: number;
  plannedQuantity: number;
  netVsPlanned: number;
  status: ClientDashboardStockStatus;
};

export type ClientDashboardFilters = {
  farmId?: string;
  campaign?: string;
  from?: string;
  to?: string;
};

export type ClientDashboardSourceFarm = {
  id: string;
  name: string;
  location: string | null;
  surface: number;
};

export type ClientDashboardSourceLot = {
  id: string;
  farmId: string;
  name: string;
  coords: string | null;
  polygon: GeoJsonPolygon | null;
  area: number;
  crop: string | null;
  campaign: string | null;
  active: boolean;
  history: LotHistory;
};

/**
 * A daily report photo as the dashboard reads it: `url` is the authenticated
 * file route (S8.7); the stored file key is never read.
 */
export type ClientDashboardSourcePhoto = {
  id: string;
  entityId: string;
  url: string;
  orderIndex: number;
};

export type ClientDashboardSourceReportItem = {
  id: string;
  inputId: string;
  inputName: string;
  quantity: number;
  unit: string;
};

export type ClientDashboardSourceApprovedReport = {
  id: string;
  lotId: string;
  lotName: string;
  farmId: string;
  farmName: string;
  companyName: string;
  laborTypeId: string;
  laborTypeName: string;
  laborKind: LaborKind;
  date: Date;
  hectares: number;
  hours: number;
  crop: string | null;
  campaign: string | null;
  harvestedKg: number | null;
  approvedAt: Date | null;
  items: ClientDashboardSourceReportItem[];
  photos: ClientDashboardSourcePhoto[];
};

export type ClientDashboardSourceTask = {
  id: string;
  lotId: string;
  lotName: string;
  farmId: string;
  farmName: string;
  laborTypeName: string;
  laborKind: LaborKind;
  status: 'PENDIENTE' | 'EN_PROGRESO' | 'FINALIZADA';
  prescriptionStatus: 'NO_REQUIERE' | 'SIN_RECETA' | 'CON_RECETA';
  startedAt: Date | null;
  finishedAt: Date | null;
};

export type ClientDashboardSourceRecipeItem = {
  id: string;
  inputName: string;
  dose: number;
  dosageBasis: 'POR_HECTAREA' | 'CONCENTRACION';
  unit: string | null;
};

export type ClientDashboardSourceRecipe = {
  id: string;
  lotId: string;
  date: Date;
  crop: string | null;
  pest: string | null;
  observations: string | null;
  sprayVolume: number;
  sprayVolumeUnit: string;
  reapplicationDate: Date | null;
  items: ClientDashboardSourceRecipeItem[];
};

export type ClientDashboardSourceReception = {
  id: string;
  date: Date;
  status: 'PENDIENTE_VALIDACION' | 'VALIDADA' | 'RECHAZADA';
  itemsCount: number;
};

export type ClientDashboardSourceData = {
  client: {
    id: string;
    name: string;
  };
  farms: ClientDashboardSourceFarm[];
  lots: ClientDashboardSourceLot[];
  approvedReports: ClientDashboardSourceApprovedReport[];
  tasks: ClientDashboardSourceTask[];
  activeRecipes: ClientDashboardSourceRecipe[];
  receptions: ClientDashboardSourceReception[];
};

export type ClientDashboardFarm = {
  id: string;
  name: string;
  location: string | null;
  surface: number;
  lotsCount: number;
  totalAreaHa: number;
};

export type ClientDashboardLotRecipe = {
  id: string;
  date: string;
  crop: string | null;
  pest: string | null;
  sprayVolume: number;
  sprayVolumeUnit: string;
  reapplicationDate: string | null;
  items: ClientDashboardSourceRecipeItem[];
};

export type ClientDashboardLot = {
  id: string;
  farmId: string;
  farmName: string;
  name: string;
  coords: string | null;
  polygon: GeoJsonPolygon | null;
  area: number;
  active: boolean;
  state: LotState;
  crop: string | null;
  campaign: string | null;
  sownHectares: number;
  harvestedHectares: number;
  harvestedKg: number;
  yieldKgPerHa: number | null;
  reportsCount: number;
  lastActivityDate: string | null;
  lastLaborName: string | null;
  activeRecipe: ClientDashboardLotRecipe | null;
};

export type ClientDashboardStateCounts = Record<LotState, number>;

export type ClientDashboardCropBreakdown = {
  crop: string;
  lotsCount: number;
  totalAreaHa: number;
  sownHectares: number;
  harvestedHectares: number;
  harvestedKg: number;
  avgYieldKgPerHa: number | null;
};

export type ClientDashboardLaborProgress = {
  kind: Exclude<LaborKind, 'OTRO'>;
  label: string;
  workedHectares: number;
  coveredHectares: number;
  coveragePct: number;
  reportsCount: number;
};

export type ClientDashboardWeeklyPoint = {
  weekStart: string;
  label: string;
  hectares: number;
  harvestedKg: number;
  reportsCount: number;
};

export type ClientDashboardTodayTask = {
  id: string;
  lotId: string;
  lotName: string;
  farmName: string;
  laborTypeName: string;
  laborKind: LaborKind;
  status: 'PENDIENTE' | 'EN_PROGRESO' | 'FINALIZADA';
  prescriptionStatus: 'NO_REQUIERE' | 'SIN_RECETA' | 'CON_RECETA';
  startedAt: string | null;
  finishedAt: string | null;
};

export type ClientDashboardActivityPhoto = {
  id: string;
  url: string;
  orderIndex: number;
};

export type ClientDashboardActivityItem = {
  id: string;
  lotId: string;
  lotName: string;
  farmId: string;
  farmName: string;
  companyName: string;
  laborTypeName: string;
  laborKind: LaborKind;
  date: string;
  hectares: number;
  hours: number;
  crop: string | null;
  campaign: string | null;
  harvestedKg: number | null;
  yieldKgPerHa: number | null;
  items: ClientDashboardSourceReportItem[];
  photos: ClientDashboardActivityPhoto[];
};

export type ClientDashboardReceptionSummary = {
  pendingCount: number;
  validatedCount: number;
  recent: Array<{
    id: string;
    date: string;
    status: 'PENDIENTE_VALIDACION' | 'VALIDADA' | 'RECHAZADA';
    itemsCount: number;
  }>;
};

export type ClientDashboardSummary = {
  totalFarms: number;
  totalLots: number;
  activeLots: number;
  totalSurfaceHa: number;
  sownHectares: number;
  appliedHectares: number;
  harvestedHectares: number;
  totalHarvestedKg: number;
  avgYieldKgPerHa: number | null;
  approvedReportsCount: number;
  todayTasksCount: number;
  inProgressTasksCount: number;
  lowOrMissingInputsCount: number;
  pendingReceptionsCount: number;
};

export type ClientDashboardOutput = {
  client: {
    id: string;
    name: string;
  };
  appliedFilters: {
    farmId: string | null;
    campaign: string | null;
    from: string | null;
    to: string | null;
  };
  farms: ClientDashboardFarm[];
  campaigns: string[];
  summary: ClientDashboardSummary;
  lotStateCounts: ClientDashboardStateCounts;
  lots: ClientDashboardLot[];
  cropBreakdown: ClientDashboardCropBreakdown[];
  laborProgress: ClientDashboardLaborProgress[];
  weeklyActivity: ClientDashboardWeeklyPoint[];
  todayTasks: ClientDashboardTodayTask[];
  recentActivities: ClientDashboardActivityItem[];
  stockBalance: ClientDashboardStockItem[];
  receptions: ClientDashboardReceptionSummary;
};

export type ClientDashboardReportSummaryInput = {
  farmId?: string;
  campaign?: string;
  from?: string;
  to?: string;
  periodLabel?: string;
  selectedMetrics?: string[];
};

export type ClientDashboardReportSummaryOutput = {
  source: 'ai' | 'fallback';
  model: string | null;
  summaryParagraph: string;
  keyHighlights: string[];
  attentionItems: string[];
};
