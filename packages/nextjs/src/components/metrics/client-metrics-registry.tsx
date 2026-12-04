"use client";

import { useState, type DragEvent, type ReactNode } from "react";
import Link from "next/link";
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  ProgressBar,
  StatusBadge,
  type Tone,
} from "@/components/ui/primitives";
import { BarChart, Donut, TrendChart, type ChartSeries } from "@/components/ui/charts";
import {
  AlertIcon,
  ArrowRightIcon,
  ChartIcon,
  ChevronRightIcon,
  FieldIcon,
  GripIcon,
  InputsIcon,
  ProductionIcon,
  XIcon,
} from "@/components/ui/icons";
import {
  CROP_DONUT_PALETTE,
  LABOR_PROGRESS_TONE,
  RECEPTION_BADGE_MAP,
  STOCK_BADGE_MAP,
  fmtDate,
  fmtHarvestAmount,
  fmtQuintalesPerHa,
  num0,
  num1,
} from "@/components/dashboard/client-dashboard-format";
import {
  LOT_STATE_COLORS,
  LOT_STATE_LABELS,
  LOT_STATES,
} from "@/lib/lot-map";
import {
  DOSAGE_BASIS_LABELS,
  type ClientDashboardDTO,
  type GrainPricesResponse,
  type LaborKind,
} from "@/api/client";

const LABOR_KIND_LABELS: Record<LaborKind, string> = {
  SIEMBRA: "Siembra",
  PULVERIZACION: "Pulverización",
  FERTILIZACION: "Fertilización",
  COSECHA: "Cosecha",
  OTRO: "Otras labores",
};

const LABOR_KIND_TONE: Record<LaborKind, Tone> = {
  SIEMBRA: "green",
  PULVERIZACION: "wheat",
  FERTILIZACION: "slate",
  COSECHA: "earth",
  OTRO: "slate",
};

/* ------------------------------------------------------------------ */
/* Registry types & persistence                                        */
/* ------------------------------------------------------------------ */

export type MetricWidgetCategory =
  | "produccion"
  | "lotes"
  | "insumos"
  | "mercado";

export const METRIC_CATEGORY_LABELS: Record<MetricWidgetCategory, string> = {
  produccion: "Producción y rinde",
  lotes: "Lotes y superficie",
  insumos: "Insumos y stock",
  mercado: "Mercado",
};

export type MetricWidgetSize = "half" | "full";

export type ClientMetricWidgetId =
  | "crop-breakdown"
  | "labor-progress"
  | "weekly-rhythm"
  | "stock-balance"
  | "yield-by-lot"
  | "hours-efficiency"
  | "lot-states"
  | "receptions-summary"
  | "input-shortages"
  | "active-recipes"
  | "sown-vs-harvested"
  | "harvest-valuation";

export type MetricWidgetRenderContext = {
  dashboard: ClientDashboardDTO;
  loading: boolean;
  hasMultipleOwnFarms: boolean;
  grainPrices: GrainPricesResponse | null;
  marketLoading: boolean;
};

export type SavedMetricWidgetItem = {
  id: ClientMetricWidgetId;
  span: MetricWidgetSize;
};

export type MetricWidgetDefinition = {
  id: ClientMetricWidgetId;
  title: string;
  description: string;
  category: MetricWidgetCategory;
  defaultEnabled: boolean;
  size: MetricWidgetSize;
  render: (ctx: MetricWidgetRenderContext) => ReactNode;
};

/* ------------------------------------------------------------------ */
/* Individual metric widgets (all backed by real DTO data)             */
/* ------------------------------------------------------------------ */

function CropBreakdownWidget({ dashboard }: { dashboard: ClientDashboardDTO }) {
  const segments = dashboard.cropBreakdown.map((item, idx) => ({
    label: item.crop,
    value: item.totalAreaHa,
    color: CROP_DONUT_PALETTE[idx % CROP_DONUT_PALETTE.length],
  }));

  return (
    <Card className="flex flex-1 flex-col overflow-hidden">
      <CardHeader
        title="Cultivos y rendimiento"
        subtitle="Superficie asignada por cultivo y producción cosechada en el período."
        action={
          <Badge tone="green">
            {dashboard.cropBreakdown.length}{" "}
            {dashboard.cropBreakdown.length === 1 ? "cultivo" : "cultivos"}
          </Badge>
        }
      />
      <div className="flex-1 p-5">
        {dashboard.cropBreakdown.length === 0 ? (
          <EmptyState
            icon={<FieldIcon />}
            title="Sin cultivos registrados"
            subtitle="Cuando los lotes tengan un cultivo asignado o partes de siembra aprobados aparecerán aquí."
          />
        ) : (
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="flex shrink-0 flex-col items-center">
              <Donut
                segments={segments}
                size={156}
                thickness={20}
                ariaLabel="Distribución de superficie por cultivo"
                center={
                  <div className="text-center">
                    <p className="op-num text-xl font-bold text-ink">
                      {num0.format(dashboard.summary.totalSurfaceHa)}
                    </p>
                    <p className="op-label">ha totales</p>
                  </div>
                }
              />
            </div>

            <div className="min-w-0 flex-1 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-agro-border text-[11px] uppercase tracking-wider text-ink-faint">
                  <tr>
                    <th className="pb-2 font-semibold">Cultivo</th>
                    <th className="pb-2 text-right font-semibold">Sup.</th>
                    <th className="pb-2 text-right font-semibold">Cosecha</th>
                    <th className="pb-2 text-right font-semibold">Rinde</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-agro-border">
                  {dashboard.cropBreakdown.map((row, idx) => {
                    const rowHarvest = fmtHarvestAmount(row.harvestedKg);
                    const rowQq = fmtQuintalesPerHa(row.avgYieldKgPerHa);
                    return (
                      <tr key={row.crop}>
                        <td className="py-2 pr-2">
                          <span className="inline-flex items-center gap-2 font-semibold text-ink">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{
                                backgroundColor:
                                  CROP_DONUT_PALETTE[idx % CROP_DONUT_PALETTE.length],
                              }}
                            />
                            {row.crop}
                          </span>
                          <p className="pl-4.5 text-[11px] text-ink-soft">
                            {row.lotsCount} {row.lotsCount === 1 ? "lote" : "lotes"}
                          </p>
                        </td>
                        <td className="op-num py-2 text-right text-ink">
                          {num1.format(row.totalAreaHa)} ha
                        </td>
                        <td className="op-num py-2 text-right font-medium text-ink">
                          {row.harvestedKg > 0
                            ? `${rowHarvest.value} ${rowHarvest.unit}`
                            : "—"}
                        </td>
                        <td className="op-num py-2 text-right text-ink-soft">
                          {rowQq ?? "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

function LaborProgressWidget({ dashboard }: { dashboard: ClientDashboardDTO }) {
  return (
    <Card className="flex flex-1 flex-col overflow-hidden">
      <CardHeader
        title="Avance de campaña por labor"
        subtitle="Cobertura sobre la superficie total del establecimiento (lotes con parte aprobado)."
        action={
          <Badge tone="slate">
            {num0.format(dashboard.summary.totalSurfaceHa)} ha base
          </Badge>
        }
      />
      <div className="flex-1 space-y-4 p-5">
        {dashboard.laborProgress.map((stage) => (
          <div key={stage.kind}>
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className="font-semibold text-ink">{stage.label}</span>
              <span className="op-num text-xs text-ink-soft">
                <strong className="text-ink">
                  {num1.format(stage.coveredHectares)} ha
                </strong>{" "}
                cubiertas ({stage.coveragePct}%) · {num1.format(stage.workedHectares)} ha pasadas ·{" "}
                {stage.reportsCount} {stage.reportsCount === 1 ? "parte" : "partes"}
              </span>
            </div>
            <ProgressBar
              value={stage.coveragePct}
              tone={LABOR_PROGRESS_TONE[stage.kind]}
              label={`Avance de ${stage.label}: ${stage.coveragePct}%`}
            />
          </div>
        ))}
      </div>
    </Card>
  );
}

function WeeklyRhythmWidget({
  dashboard,
  loading,
}: {
  dashboard: ClientDashboardDTO;
  loading: boolean;
}) {
  const [weeklyMetric, setWeeklyMetric] = useState<"hectares" | "harvest">("hectares");
  const labels = dashboard.weeklyActivity.map((w) => w.label);

  const series: ChartSeries[] =
    weeklyMetric === "harvest"
      ? [
          {
            key: "harvest",
            label: "Cosecha semanal",
            color: "var(--color-agro-earth)",
            values: dashboard.weeklyActivity.map(
              (w) => Math.round((w.harvestedKg / 1000) * 10) / 10,
            ),
          },
        ]
      : [
          {
            key: "hectares",
            label: "Superficie trabajada",
            color: "var(--color-agro-green)",
            values: dashboard.weeklyActivity.map((w) => w.hectares),
          },
        ];

  return (
    <Card className="flex flex-1 flex-col overflow-hidden">
      <CardHeader
        title="Ritmo semanal de trabajo"
        subtitle="Evolución semanal de los últimos 2 meses según partes aprobados."
        action={
          <div className="flex items-center gap-1 rounded-lg border border-agro-border bg-base-subtle p-0.5">
            <button
              type="button"
              onClick={() => setWeeklyMetric("hectares")}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                weeklyMetric === "hectares"
                  ? "bg-card text-ink shadow-sm"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              Hectáreas
            </button>
            <button
              type="button"
              onClick={() => setWeeklyMetric("harvest")}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                weeklyMetric === "harvest"
                  ? "bg-card text-ink shadow-sm"
                  : "text-ink-soft hover:text-ink"
              }`}
            >
              Cosecha (tn)
            </button>
          </div>
        }
      />
      <div className="flex-1 px-4 pb-4 pt-5">
        <TrendChart
          labels={labels}
          series={series}
          unit={weeklyMetric === "harvest" ? "tn" : "ha"}
          height={240}
          loading={loading}
          ariaLabel={
            weeklyMetric === "harvest"
              ? "Toneladas cosechadas por semana"
              : "Hectáreas trabajadas por semana"
          }
          emptyMessage={
            weeklyMetric === "harvest"
              ? "Todavía no hay cosechas aprobadas en las últimas 8 semanas."
              : "Todavía no hay partes aprobados en las últimas 8 semanas."
          }
        />
      </div>
    </Card>
  );
}

function StockBalanceWidget({
  dashboard,
  loading,
}: {
  dashboard: ClientDashboardDTO;
  loading: boolean;
}) {
  const top = [...dashboard.stockBalance]
    .sort(
      (a, b) =>
        Math.max(b.receivedQuantity, b.availableQuantity, b.consumedQuantity) -
        Math.max(a.receivedQuantity, a.availableQuantity, a.consumedQuantity),
    )
    .slice(0, 6);

  const labels = top.map((item) => {
    const shortName =
      item.inputName.length > 13 ? `${item.inputName.slice(0, 12)}…` : item.inputName;
    return `${shortName} (${item.unit})`;
  });

  const series: ChartSeries[] = [
    {
      key: "received",
      label: "Ingresado",
      color: "var(--semantic-info)",
      values: top.map((item) => item.receivedQuantity),
    },
    {
      key: "consumed",
      label: "Consumido",
      color: "var(--color-agro-earth)",
      values: top.map((item) => item.consumedQuantity),
    },
    {
      key: "available",
      label: "Disponible",
      color: "var(--color-agro-green)",
      values: top.map((item) => item.availableQuantity),
    },
  ];

  return (
    <Card className="flex flex-1 flex-col overflow-hidden">
      <CardHeader
        title="Balance de insumos"
        subtitle="Ingresado vs. consumido en tus lotes vs. disponible actual."
        action={
          <Link href="/dashboard/insumos" className="op-btn op-btn--quiet">
            Ver detalle <ArrowRightIcon className="h-4 w-4" />
          </Link>
        }
      />
      <div className="flex-1 px-4 pb-4 pt-5">
        <BarChart
          labels={labels}
          series={series}
          height={220}
          loading={loading}
          ariaLabel="Balance de insumos ingresados, consumidos y disponibles"
          emptyMessage="Todavía no tenés movimientos de insumos registrados."
        />

        {dashboard.stockBalance.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-2 border-t border-agro-border pt-3">
            {dashboard.stockBalance.slice(0, 6).map((item) => (
              <li
                key={item.inputId}
                className="inline-flex items-center gap-2 rounded-lg border border-agro-border bg-base-subtle/40 px-2.5 py-1.5 text-xs"
              >
                <span className="font-medium text-ink">{item.inputName}</span>
                <span className="op-num text-ink-soft">
                  {num1.format(item.availableQuantity)} {item.unit}
                </span>
                <StatusBadge status={item.status} map={STOCK_BADGE_MAP} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Card>
  );
}

function YieldByLotWidget({
  dashboard,
  hasMultipleOwnFarms,
}: {
  dashboard: ClientDashboardDTO;
  hasMultipleOwnFarms: boolean;
}) {
  const harvestedLots = [...dashboard.lots]
    .filter((l) => l.harvestedKg > 0)
    .sort((a, b) => (b.yieldKgPerHa ?? 0) - (a.yieldKgPerHa ?? 0) || b.harvestedKg - a.harvestedKg)
    .slice(0, 8);

  const maxYield = Math.max(
    ...harvestedLots.map((l) => l.yieldKgPerHa ?? 0),
    1,
  );

  return (
    <Card className="flex flex-1 flex-col overflow-hidden">
      <CardHeader
        title="Rinde por lote"
        subtitle="Comparación de rendimiento (qq/ha) y volumen cosechado entre lotes."
        action={
          <Badge tone={harvestedLots.length > 0 ? "green" : "slate"}>
            {harvestedLots.length} {harvestedLots.length === 1 ? "lote" : "lotes"}
          </Badge>
        }
      />
      <div className="flex-1 p-5">
        {harvestedLots.length === 0 ? (
          <EmptyState
            icon={<ChartIcon />}
            title="Sin cosechas aprobadas"
            subtitle="Cuando haya partes de cosecha aprobados vas a poder comparar el rinde de cada lote."
          />
        ) : (
          <ul className="space-y-3.5">
            {harvestedLots.map((lot) => {
              const harvest = fmtHarvestAmount(lot.harvestedKg);
              const qq = fmtQuintalesPerHa(lot.yieldKgPerHa);
              const pct =
                typeof lot.yieldKgPerHa === "number" && lot.yieldKgPerHa > 0
                  ? Math.max(4, Math.round((lot.yieldKgPerHa / maxYield) * 100))
                  : 0;
              return (
                <li key={lot.id} className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold text-ink">
                      {hasMultipleOwnFarms ? `${lot.farmName} · ${lot.name}` : lot.name}
                      {lot.crop ? (
                        <span className="ml-1.5 font-normal text-ink-soft">
                          ({lot.crop})
                        </span>
                      ) : null}
                    </span>
                    <span className="op-num text-ink-soft">
                      <strong className="text-ink">{qq ?? "—"}</strong> ·{" "}
                      {harvest.value} {harvest.unit}
                    </span>
                  </div>
                  <ProgressBar
                    value={pct}
                    tone="earth"
                    label={`Rinde de ${lot.name}`}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}

function HoursEfficiencyWidget({ dashboard }: { dashboard: ClientDashboardDTO }) {
  const activities = dashboard.recentActivities;
  const totalHours = activities.reduce((acc, a) => acc + a.hours, 0);
  const totalHectares = activities.reduce((acc, a) => acc + a.hectares, 0);
  const avgHaPerHour = totalHours > 0 ? totalHectares / totalHours : null;

  const byKindMap = new Map<
    LaborKind,
    { kind: LaborKind; hours: number; hectares: number; count: number }
  >();
  for (const act of activities) {
    const prev = byKindMap.get(act.laborKind) ?? {
      kind: act.laborKind,
      hours: 0,
      hectares: 0,
      count: 0,
    };
    prev.hours += act.hours;
    prev.hectares += act.hectares;
    prev.count += 1;
    byKindMap.set(act.laborKind, prev);
  }
  const byKind = [...byKindMap.values()].sort((a, b) => b.hours - a.hours);

  return (
    <Card className="flex flex-1 flex-col overflow-hidden">
      <CardHeader
        title="Horas y eficiencia de labor"
        subtitle="Capacidad operativa y distribución de horas según partes aprobados."
        action={
          <Badge tone="slate">
            {activities.length} {activities.length === 1 ? "parte" : "partes"}
          </Badge>
        }
      />
      <div className="flex-1 p-5">
        {activities.length === 0 ? (
          <EmptyState
            icon={<ProductionIcon />}
            title="Sin horas registradas"
            subtitle="Los tiempos y el ritmo promedio en ha/h aparecerán cuando existan partes aprobados."
          />
        ) : (
          <div className="space-y-4">
            <dl className="grid grid-cols-3 gap-3 rounded-lg border border-agro-border bg-base-subtle/40 p-3">
              <div>
                <dt className="op-label">Horas totales</dt>
                <dd className="op-num mt-0.5 text-lg font-bold text-ink">
                  {num1.format(totalHours)} hs
                </dd>
              </div>
              <div>
                <dt className="op-label">Sup. pasada</dt>
                <dd className="op-num mt-0.5 text-lg font-bold text-ink">
                  {num1.format(totalHectares)} ha
                </dd>
              </div>
              <div>
                <dt className="op-label">Ritmo medio</dt>
                <dd className="op-num mt-0.5 text-lg font-bold text-ink">
                  {avgHaPerHour !== null ? `${num1.format(avgHaPerHour)} ha/h` : "—"}
                </dd>
              </div>
            </dl>

            <ul className="space-y-3">
              {byKind.map((row) => {
                const share =
                  totalHours > 0 ? Math.round((row.hours / totalHours) * 100) : 0;
                const pace = row.hours > 0 ? row.hectares / row.hours : null;
                return (
                  <li key={row.kind} className="space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-ink">
                        {LABOR_KIND_LABELS[row.kind]}
                      </span>
                      <span className="op-num text-ink-soft">
                        <strong className="text-ink">{num1.format(row.hours)} hs</strong>{" "}
                        ({share}%) · {num1.format(row.hectares)} ha
                        {pace !== null ? ` · ${num1.format(pace)} ha/h` : ""}
                      </span>
                    </div>
                    <ProgressBar
                      value={share}
                      tone={LABOR_KIND_TONE[row.kind]}
                      label={`${LABOR_KIND_LABELS[row.kind]}: ${share}% de horas`}
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

function LotStatesWidget({ dashboard }: { dashboard: ClientDashboardDTO }) {
  const areaByState = new Map(LOT_STATES.map((s) => [s, 0]));
  for (const lot of dashboard.lots) {
    areaByState.set(lot.state, (areaByState.get(lot.state) ?? 0) + lot.area);
  }

  const segments = LOT_STATES.map((state) => ({
    label: LOT_STATE_LABELS[state],
    value: dashboard.lotStateCounts[state] ?? 0,
    color: LOT_STATE_COLORS[state],
  })).filter((s) => s.value > 0);

  return (
    <Card className="flex flex-1 flex-col overflow-hidden">
      <CardHeader
        title="Distribución de lotes por estado"
        subtitle="Cantidad de lotes y hectáreas agrupadas según su etapa actual."
        action={
          <Badge tone="slate">
            {dashboard.lots.length} {dashboard.lots.length === 1 ? "lote" : "lotes"}
          </Badge>
        }
      />
      <div className="flex-1 p-5">
        {dashboard.lots.length === 0 ? (
          <EmptyState
            icon={<FieldIcon />}
            title="Sin lotes en este filtro"
            subtitle="Cambiá el filtro de establecimiento o campaña para ver tus lotes."
          />
        ) : (
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="flex shrink-0 flex-col items-center">
              <Donut
                segments={segments}
                size={150}
                thickness={20}
                ariaLabel="Lotes por estado"
                center={
                  <div className="text-center">
                    <p className="op-num text-xl font-bold text-ink">
                      {dashboard.lots.length}
                    </p>
                    <p className="op-label">lotes</p>
                  </div>
                }
              />
            </div>

            <ul className="min-w-0 flex-1 divide-y divide-agro-border text-xs">
              {LOT_STATES.map((state) => {
                const count = dashboard.lotStateCounts[state] ?? 0;
                const ha = areaByState.get(state) ?? 0;
                return (
                  <li
                    key={state}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <span className="inline-flex items-center gap-2 font-medium text-ink">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-sm ring-1 ring-black/10"
                        style={{ backgroundColor: LOT_STATE_COLORS[state] }}
                      />
                      {LOT_STATE_LABELS[state]}
                    </span>
                    <span className="op-num text-ink-soft">
                      <strong className="text-ink">{count}</strong> ({num1.format(ha)} ha)
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

function ReceptionsSummaryWidget({ dashboard }: { dashboard: ClientDashboardDTO }) {
  const { pendingCount, validatedCount, recent } = dashboard.receptions;

  return (
    <Card className="flex flex-1 flex-col overflow-hidden">
      <CardHeader
        title="Recepciones de insumos"
        subtitle="Resumen de remitos validados, pendientes e ingresos recientes."
        action={
          <Link href="/dashboard/insumos" className="op-btn op-btn--quiet">
            Ir a Insumos <ArrowRightIcon className="h-4 w-4" />
          </Link>
        }
      />
      <div className="flex-1 p-5">
        <div className="mb-4 grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-agro-border bg-base-subtle/40 p-3">
            <p className="op-label">Validadas</p>
            <p className="op-num mt-1 text-2xl font-bold text-ink">{validatedCount}</p>
          </div>
          <div className="rounded-lg border border-agro-border bg-base-subtle/40 p-3">
            <p className="op-label">Pendientes</p>
            <p
              className={`op-num mt-1 text-2xl font-bold ${
                pendingCount > 0 ? "op-signal-text" : "text-ink"
              }`}
            >
              {pendingCount}
            </p>
          </div>
        </div>

        {recent.length === 0 ? (
          <EmptyState
            icon={<InputsIcon />}
            title="Sin recepciones"
            subtitle="Tus ingresos de mercadería aparecerán acá."
          />
        ) : (
          <ul className="divide-y divide-agro-border rounded-lg border border-agro-border">
            {recent.map((rec) => (
              <li
                key={rec.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <div>
                  <p className="op-num font-semibold text-ink">{fmtDate(rec.date)}</p>
                  <p className="text-xs text-ink-soft">
                    {rec.itemsCount} {rec.itemsCount === 1 ? "producto" : "productos"}
                  </p>
                </div>
                <StatusBadge status={rec.status} map={RECEPTION_BADGE_MAP} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

const arsFmt = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

function normalizeGrainKey(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function daysUntilTarget(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const target = new Date(parsed);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
}

function InputShortagesWidget({ dashboard }: { dashboard: ClientDashboardDTO }) {
  const rows = [...dashboard.stockBalance].sort(
    (a, b) => a.netVsPlanned - b.netVsPlanned,
  );
  const missingCount = rows.filter((r) => r.status === "FALTANTE").length;

  return (
    <Card className="flex flex-1 flex-col overflow-hidden">
      <CardHeader
        title="Faltantes y cobertura vs. recetas"
        subtitle="Saldo disponible comparado contra el volumen comprometido en recetas activas."
        action={
          <div className="flex items-center gap-2">
            <Badge tone={missingCount > 0 ? "earth" : "green"}>
              {missingCount > 0 ? `${missingCount} faltantes` : "Cubierto"}
            </Badge>
            <Link href="/dashboard/insumos" className="op-btn op-btn--quiet">
              Ir a Insumos <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>
        }
      />
      <div className="flex-1 p-5">
        {rows.length === 0 ? (
          <EmptyState
            icon={<InputsIcon />}
            title="Sin movimientos de insumos"
            subtitle="Cuando registres ingresos o recetas activas vas a ver el saldo neto acá."
          />
        ) : (
          <ul className="divide-y divide-agro-border rounded-lg border border-agro-border">
            {rows.slice(0, 8).map((row) => (
              <li
                key={row.inputId}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{row.inputName}</p>
                  <p className="op-num mt-0.5 text-ink-soft">
                    Disp.: {num1.format(row.availableQuantity)} {row.unit} · Recetas:{" "}
                    {num1.format(row.plannedQuantity)} {row.unit}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`op-num font-semibold ${
                      row.netVsPlanned < 0
                        ? "text-danger"
                        : row.netVsPlanned > 0
                          ? "text-success"
                          : "text-ink-soft"
                    }`}
                  >
                    {row.netVsPlanned > 0 ? "+" : ""}
                    {num1.format(row.netVsPlanned)} {row.unit}
                  </span>
                  <StatusBadge status={row.status} map={STOCK_BADGE_MAP} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function ActiveRecipesWidget({
  dashboard,
  hasMultipleOwnFarms,
}: {
  dashboard: ClientDashboardDTO;
  hasMultipleOwnFarms: boolean;
}) {
  const lotsWithRecipe = dashboard.lots
    .filter((l) => Boolean(l.activeRecipe))
    .sort((a, b) => {
      const ar = a.activeRecipe?.reapplicationDate
        ? new Date(a.activeRecipe.reapplicationDate).getTime()
        : Number.POSITIVE_INFINITY;
      const br = b.activeRecipe?.reapplicationDate
        ? new Date(b.activeRecipe.reapplicationDate).getTime()
        : Number.POSITIVE_INFINITY;
      if (ar !== br) return ar - br;
      const ad = a.activeRecipe?.date ? new Date(a.activeRecipe.date).getTime() : 0;
      const bd = b.activeRecipe?.date ? new Date(b.activeRecipe.date).getTime() : 0;
      return bd - ad;
    });

  return (
    <Card className="flex flex-1 flex-col overflow-hidden">
      <CardHeader
        title="Recetas activas y re-aplicaciones"
        subtitle="Prescripciones fitosanitarias vigentes en tus lotes y próximas fechas de doble golpe."
        action={
          <Badge tone={lotsWithRecipe.length > 0 ? "green" : "slate"}>
            {lotsWithRecipe.length} {lotsWithRecipe.length === 1 ? "receta" : "recetas"}
          </Badge>
        }
      />
      <div className="flex-1 p-5">
        {lotsWithRecipe.length === 0 ? (
          <EmptyState
            icon={<AlertIcon />}
            title="Sin recetas activas"
            subtitle="Las prescripciones emitidas para tus lotes aparecerán acá con su detalle."
          />
        ) : (
          <ul className="space-y-3">
            {lotsWithRecipe.map((lot) => {
              const recipe = lot.activeRecipe;
              if (!recipe) return null;
              const days = daysUntilTarget(recipe.reapplicationDate);
              const reapTone: Tone =
                days !== null && days <= 0
                  ? "earth"
                  : days !== null && days <= 7
                    ? "wheat"
                    : "slate";
              return (
                <li
                  key={lot.id}
                  className="rounded-lg border border-agro-border bg-base-subtle/30 p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">
                        {hasMultipleOwnFarms ? `${lot.farmName} · ${lot.name}` : lot.name}
                      </p>
                      <p className="mt-0.5 text-ink-soft">
                        {recipe.crop ?? lot.crop ?? "Cultivo s/d"} ·{" "}
                        {recipe.pest ?? "Control fitosanitario"}
                      </p>
                    </div>
                    {recipe.reapplicationDate ? (
                      <Badge tone={reapTone}>
                        Re-aplicación: {fmtDate(recipe.reapplicationDate)}
                      </Badge>
                    ) : (
                      <span className="op-num text-ink-soft">{fmtDate(recipe.date)}</span>
                    )}
                  </div>

                  <p className="op-num mt-1.5 text-ink-soft">
                    Caldo: {num1.format(recipe.sprayVolume)} {recipe.sprayVolumeUnit}
                  </p>

                  {recipe.items.length > 0 ? (
                    <ul className="mt-2 flex flex-wrap gap-1.5 border-t border-agro-border pt-2">
                      {recipe.items.map((item) => (
                        <li
                          key={item.id}
                          className="inline-flex items-center gap-1 rounded-md border border-agro-border bg-card px-2 py-0.5 text-xs"
                        >
                          <span className="font-medium text-ink">{item.inputName}:</span>
                          <span className="op-num text-ink-soft">
                            {num1.format(item.dose)} {item.unit ?? ""} (
                            {DOSAGE_BASIS_LABELS[item.dosageBasis]})
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}

function SownVsHarvestedWidget({
  dashboard,
  hasMultipleOwnFarms,
}: {
  dashboard: ClientDashboardDTO;
  hasMultipleOwnFarms: boolean;
}) {
  const activeLots = dashboard.lots.filter(
    (l) => l.sownHectares > 0 || l.harvestedHectares > 0,
  );
  const totalSown = dashboard.summary.sownHectares;
  const totalHarvested = dashboard.summary.harvestedHectares;
  const overallPct =
    totalSown > 0 ? Math.min(100, Math.round((totalHarvested / totalSown) * 100)) : 0;

  return (
    <Card className="flex flex-1 flex-col overflow-hidden">
      <CardHeader
        title="Sembrado vs. cosechado por lote"
        subtitle="Avance de cosecha sobre la superficie ya sembrada de cada lote."
        action={<Badge tone="green">{overallPct}% cosechado</Badge>}
      />
      <div className="flex-1 p-5">
        {activeLots.length === 0 ? (
          <EmptyState
            icon={<FieldIcon />}
            title="Sin superficie sembrada ni cosechada"
            subtitle="Los lotes con partes de siembra o cosecha aprobados aparecerán acá."
          />
        ) : (
          <div className="space-y-4">
            <dl className="grid grid-cols-3 gap-3 rounded-lg border border-agro-border bg-base-subtle/40 p-3">
              <div>
                <dt className="op-label">Sembrado</dt>
                <dd className="op-num mt-0.5 text-lg font-bold text-ink">
                  {num1.format(totalSown)} ha
                </dd>
              </div>
              <div>
                <dt className="op-label">Cosechado</dt>
                <dd className="op-num mt-0.5 text-lg font-bold text-ink">
                  {num1.format(totalHarvested)} ha
                </dd>
              </div>
              <div>
                <dt className="op-label">Pendiente</dt>
                <dd className="op-num mt-0.5 text-lg font-bold text-ink">
                  {num1.format(Math.max(0, totalSown - totalHarvested))} ha
                </dd>
              </div>
            </dl>

            <ul className="space-y-3">
              {activeLots.slice(0, 8).map((lot) => {
                const base = lot.sownHectares > 0 ? lot.sownHectares : lot.area;
                const pct =
                  base > 0
                    ? Math.min(100, Math.round((lot.harvestedHectares / base) * 100))
                    : 0;
                return (
                  <li key={lot.id} className="space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-ink">
                        {hasMultipleOwnFarms ? `${lot.farmName} · ${lot.name}` : lot.name}
                        {lot.crop ? (
                          <span className="ml-1.5 font-normal text-ink-soft">
                            ({lot.crop})
                          </span>
                        ) : null}
                      </span>
                      <span className="op-num text-ink-soft">
                        <strong className="text-ink">
                          {num1.format(lot.harvestedHectares)}
                        </strong>{" "}
                        / {num1.format(base)} ha ({pct}%)
                      </span>
                    </div>
                    <ProgressBar
                      value={pct}
                      tone="green"
                      label={`Cosecha en ${lot.name}: ${pct}%`}
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

function HarvestValuationWidget({ ctx }: { ctx: MetricWidgetRenderContext }) {
  const { dashboard, grainPrices, marketLoading } = ctx;
  const harvestedCrops = dashboard.cropBreakdown.filter((c) => c.harvestedKg > 0);
  const boardPrices = grainPrices?.prices ?? [];

  const matchedRows = harvestedCrops.map((crop) => {
    const key = normalizeGrainKey(crop.crop);
    const board =
      boardPrices.find(
        (p) =>
          key.includes(normalizeGrainKey(p.grain)) ||
          key.includes(normalizeGrainKey(p.label)),
      ) ?? null;
    const tons = crop.harvestedKg / 1000;
    const estUsd =
      board && board.pricePerTonUsd !== null ? tons * board.pricePerTonUsd : null;
    const estArs =
      board && board.pricePerTonArs !== null ? tons * board.pricePerTonArs : null;
    return {
      crop: crop.crop,
      tons,
      boardLabel: board?.label ?? null,
      estUsd,
      estArs,
    };
  });

  const totalUsd = matchedRows.reduce((acc, r) => acc + (r.estUsd ?? 0), 0);
  const totalArs = matchedRows.reduce((acc, r) => acc + (r.estArs ?? 0), 0);
  const hasAnyValuation = matchedRows.some(
    (r) => r.estUsd !== null || r.estArs !== null,
  );
  const unmatchedCount = matchedRows.filter(
    (r) => r.estUsd === null && r.estArs === null,
  ).length;

  return (
    <Card className="flex flex-1 flex-col overflow-hidden">
      <CardHeader
        title="Valorización bruta estimada (BCR)"
        subtitle="Cálculo de referencia cruzando toneladas cosechadas con la pizarra de cereales del día."
        action={
          grainPrices ? (
            <Badge tone="wheat">BCR {fmtDate(grainPrices.date)}</Badge>
          ) : null
        }
      />
      <div className="flex-1 p-5">
        {marketLoading && !grainPrices ? (
          <div className="skeleton h-40 w-full" aria-hidden="true" />
        ) : harvestedCrops.length === 0 ? (
          <EmptyState
            icon={<ChartIcon />}
            title="Sin cosechas aprobadas"
            subtitle="Necesitás al menos una cosecha aprobada para estimar el valor bruto según pizarra."
          />
        ) : !grainPrices || boardPrices.length === 0 ? (
          <EmptyState
            icon={<ChartIcon />}
            title="Pizarra BCR no disponible"
            subtitle="No pudimos obtener las cotizaciones de referencia en este momento."
          />
        ) : (
          <div className="space-y-4">
            <dl className="grid grid-cols-1 gap-3 rounded-lg border border-agro-border bg-base-subtle/40 p-3 sm:grid-cols-2">
              <div>
                <dt className="op-label">Estimado en dólares</dt>
                <dd className="op-num mt-0.5 text-xl font-bold text-ink">
                  {hasAnyValuation ? `US$ ${num0.format(totalUsd)}` : "S/C"}
                </dd>
              </div>
              <div>
                <dt className="op-label">Estimado en pesos</dt>
                <dd className="op-num mt-0.5 text-xl font-bold text-ink">
                  {hasAnyValuation ? arsFmt.format(totalArs) : "S/C"}
                </dd>
              </div>
            </dl>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-agro-border text-[11px] uppercase tracking-wider text-ink-faint">
                  <tr>
                    <th className="pb-2 font-semibold">Cultivo</th>
                    <th className="pb-2 text-right font-semibold">Cosecha</th>
                    <th className="pb-2 text-right font-semibold">US$ est.</th>
                    <th className="pb-2 text-right font-semibold">$ ARS est.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-agro-border">
                  {matchedRows.map((row) => (
                    <tr key={row.crop}>
                      <td className="py-2 pr-2 font-semibold text-ink">
                        {row.crop}
                        {row.boardLabel && row.boardLabel !== row.crop ? (
                          <span className="ml-1 font-normal text-ink-soft">
                            ({row.boardLabel})
                          </span>
                        ) : null}
                      </td>
                      <td className="op-num py-2 text-right text-ink-soft">
                        {num1.format(row.tons)} tn
                      </td>
                      <td className="op-num py-2 text-right font-medium text-ink">
                        {row.estUsd !== null ? `US$ ${num0.format(row.estUsd)}` : "S/C"}
                      </td>
                      <td className="op-num py-2 text-right text-ink-soft">
                        {row.estArs !== null ? arsFmt.format(row.estArs) : "S/C"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {unmatchedCount > 0 ? (
              <p className="op-caption">
                * Los cultivos sin coincidencia directa en la pizarra BCR figuran como S/C.
              </p>
            ) : null}
          </div>
        )}
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Registry definition (single source of truth for adding new widgets) */
/* ------------------------------------------------------------------ */

export const CLIENT_METRIC_WIDGETS: readonly MetricWidgetDefinition[] = [
  {
    id: "crop-breakdown",
    title: "Cultivos y rendimiento",
    description:
      "Distribución de superficie por cultivo, volumen cosechado y rinde promedio en qq/ha.",
    category: "produccion",
    defaultEnabled: true,
    size: "half",
    render: (ctx) => <CropBreakdownWidget dashboard={ctx.dashboard} />,
  },
  {
    id: "labor-progress",
    title: "Avance de campaña por labor",
    description:
      "Porcentaje de cobertura en siembra, pulverización, fertilización y cosecha.",
    category: "produccion",
    defaultEnabled: true,
    size: "half",
    render: (ctx) => <LaborProgressWidget dashboard={ctx.dashboard} />,
  },
  {
    id: "weekly-rhythm",
    title: "Ritmo semanal de trabajo",
    description:
      "Tendencia de hectáreas trabajadas o toneladas cosechadas durante las últimas 8 semanas.",
    category: "produccion",
    defaultEnabled: true,
    size: "half",
    render: (ctx) => (
      <WeeklyRhythmWidget dashboard={ctx.dashboard} loading={ctx.loading} />
    ),
  },
  {
    id: "stock-balance",
    title: "Balance de insumos",
    description:
      "Comparativa de stock ingresado, consumido y disponible por producto.",
    category: "insumos",
    defaultEnabled: true,
    size: "half",
    render: (ctx) => (
      <StockBalanceWidget dashboard={ctx.dashboard} loading={ctx.loading} />
    ),
  },
  {
    id: "yield-by-lot",
    title: "Rinde por lote",
    description:
      "Ranking comparativo de rinde (qq/ha) y cosecha total entre tus lotes.",
    category: "produccion",
    defaultEnabled: false,
    size: "half",
    render: (ctx) => (
      <YieldByLotWidget
        dashboard={ctx.dashboard}
        hasMultipleOwnFarms={ctx.hasMultipleOwnFarms}
      />
    ),
  },
  {
    id: "sown-vs-harvested",
    title: "Sembrado vs. cosechado por lote",
    description:
      "Comparación directa entre hectáreas sembradas y cosechadas para seguir el cierre de campaña.",
    category: "produccion",
    defaultEnabled: false,
    size: "half",
    render: (ctx) => (
      <SownVsHarvestedWidget
        dashboard={ctx.dashboard}
        hasMultipleOwnFarms={ctx.hasMultipleOwnFarms}
      />
    ),
  },
  {
    id: "hours-efficiency",
    title: "Horas y eficiencia de labor",
    description:
      "Horas trabajadas, superficie pasada y ritmo promedio (ha/h) por tipo de labor.",
    category: "produccion",
    defaultEnabled: false,
    size: "half",
    render: (ctx) => <HoursEfficiencyWidget dashboard={ctx.dashboard} />,
  },
  {
    id: "lot-states",
    title: "Distribución de lotes por estado",
    description:
      "Resumen de cuántos lotes y hectáreas están libres, en campaña, en cosecha o finalizados.",
    category: "lotes",
    defaultEnabled: false,
    size: "half",
    render: (ctx) => <LotStatesWidget dashboard={ctx.dashboard} />,
  },
  {
    id: "active-recipes",
    title: "Recetas activas y re-aplicaciones",
    description:
      "Lotes con prescripción vigente, dosis recetadas y próximas fechas de doble golpe.",
    category: "lotes",
    defaultEnabled: false,
    size: "half",
    render: (ctx) => (
      <ActiveRecipesWidget
        dashboard={ctx.dashboard}
        hasMultipleOwnFarms={ctx.hasMultipleOwnFarms}
      />
    ),
  },
  {
    id: "input-shortages",
    title: "Faltantes y cobertura vs. recetas",
    description:
      "Control rápido de insumos faltantes respecto a lo comprometido en recetas activas.",
    category: "insumos",
    defaultEnabled: false,
    size: "half",
    render: (ctx) => <InputShortagesWidget dashboard={ctx.dashboard} />,
  },
  {
    id: "receptions-summary",
    title: "Recepciones de insumos",
    description:
      "Conteo de remitos validados vs. pendientes de validación y últimos ingresos.",
    category: "insumos",
    defaultEnabled: false,
    size: "half",
    render: (ctx) => <ReceptionsSummaryWidget dashboard={ctx.dashboard} />,
  },
  {
    id: "harvest-valuation",
    title: "Valorización bruta estimada (BCR)",
    description:
      "Valorización de referencia de lo cosechado en US$ y $ según la pizarra BCR del día.",
    category: "mercado",
    defaultEnabled: false,
    size: "half",
    render: (ctx) => <HarvestValuationWidget ctx={ctx} />,
  },
];

export const CLIENT_METRIC_WIDGET_MAP = new Map<
  ClientMetricWidgetId,
  MetricWidgetDefinition
>(CLIENT_METRIC_WIDGETS.map((w) => [w.id, w]));

export const DEFAULT_CLIENT_METRIC_LAYOUT: SavedMetricWidgetItem[] =
  CLIENT_METRIC_WIDGETS.filter((w) => w.defaultEnabled).map((w) => ({
    id: w.id,
    span: w.size,
  }));

export const DEFAULT_CLIENT_METRIC_WIDGET_IDS: ClientMetricWidgetId[] =
  DEFAULT_CLIENT_METRIC_LAYOUT.map((item) => item.id);

const VALID_WIDGET_ID_SET = new Set<ClientMetricWidgetId>(
  CLIENT_METRIC_WIDGETS.map((w) => w.id),
);

const STORAGE_KEY_PREFIX = "agrolify.client-metrics.widgets.v1:";

export function loadSavedMetricLayout(userId: string): SavedMetricWidgetItem[] {
  if (typeof window === "undefined" || !userId) {
    return DEFAULT_CLIENT_METRIC_LAYOUT.map((item) => ({ ...item }));
  }
  try {
    const raw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${userId}`);
    if (!raw) return DEFAULT_CLIENT_METRIC_LAYOUT.map((item) => ({ ...item }));
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return DEFAULT_CLIENT_METRIC_LAYOUT.map((item) => ({ ...item }));
    }
    const seen = new Set<ClientMetricWidgetId>();
    const valid: SavedMetricWidgetItem[] = [];
    for (const item of parsed) {
      let id: ClientMetricWidgetId | null = null;
      let span: MetricWidgetSize | null = null;

      if (typeof item === "string") {
        if (VALID_WIDGET_ID_SET.has(item as ClientMetricWidgetId)) {
          id = item as ClientMetricWidgetId;
        }
      } else if (item && typeof item === "object") {
        const record = item as { id?: unknown; span?: unknown };
        if (
          typeof record.id === "string" &&
          VALID_WIDGET_ID_SET.has(record.id as ClientMetricWidgetId)
        ) {
          id = record.id as ClientMetricWidgetId;
          if (record.span === "half" || record.span === "full") {
            span = record.span;
          }
        }
      }

      if (id && !seen.has(id)) {
        seen.add(id);
        const def = CLIENT_METRIC_WIDGET_MAP.get(id);
        valid.push({
          id,
          span: span ?? def?.size ?? "half",
        });
      }
    }
    return valid;
  } catch {
    return DEFAULT_CLIENT_METRIC_LAYOUT.map((item) => ({ ...item }));
  }
}

export function saveMetricLayout(
  userId: string,
  layout: SavedMetricWidgetItem[],
): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(
      `${STORAGE_KEY_PREFIX}${userId}`,
      JSON.stringify(layout),
    );
  } catch {
    /* ignore storage quota or private mode failures */
  }
}

/* ------------------------------------------------------------------ */
/* Shared frame per active widget (clean view mode + DnD edit mode)    */
/* ------------------------------------------------------------------ */

export function MetricWidgetFrame({
  widget,
  span,
  editMode,
  isDragging,
  dropPosition,
  canMovePrev,
  canMoveNext,
  onMovePrev,
  onMoveNext,
  onToggleSpan,
  onRemove,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  children,
}: {
  widget: MetricWidgetDefinition;
  span: MetricWidgetSize;
  editMode: boolean;
  isDragging: boolean;
  dropPosition: "before" | "after" | null;
  canMovePrev: boolean;
  canMoveNext: boolean;
  onMovePrev: () => void;
  onMoveNext: () => void;
  onToggleSpan: () => void;
  onRemove: () => void;
  onDragStart: (e: DragEvent<HTMLElement>) => void;
  onDragOver: (e: DragEvent<HTMLElement>) => void;
  onDrop: (e: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  children: ReactNode;
}) {
  if (!editMode) {
    return (
      <section
        aria-label={widget.title}
        className={`flex h-full flex-col ${span === "full" ? "lg:col-span-2" : ""}`}
      >
        {children}
      </section>
    );
  }

  return (
    <section
      aria-label={widget.title}
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`relative flex h-full flex-col gap-2 rounded-card-lg p-1.5 transition-all ${
        span === "full" ? "lg:col-span-2" : ""
      } ${
        isDragging
          ? "opacity-45 ring-2 ring-dashed ring-agro-green/70"
          : dropPosition
            ? "bg-agro-green/5 ring-2 ring-agro-green"
            : "bg-base-subtle/25 ring-1 ring-dashed ring-agro-border-strong"
      }`}
    >
      {dropPosition ? (
        <span className="pointer-events-none absolute -top-2.5 right-3 z-10 rounded-full bg-agro-green px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-sm">
          {dropPosition === "before" ? "Soltar antes" : "Soltar después"}
        </span>
      ) : null}

      <div className="flex cursor-grab flex-wrap items-center justify-between gap-2 rounded-lg border border-agro-border bg-card px-3 py-1.5 shadow-sm active:cursor-grabbing">
        <div className="flex min-w-0 items-center gap-2">
          <GripIcon className="h-4 w-4 shrink-0 text-ink-faint" />
          <Badge tone="slate">{METRIC_CATEGORY_LABELS[widget.category]}</Badge>
          <span className="truncate text-xs font-semibold text-ink">
            {widget.title}
          </span>
        </div>

        <div
          className="flex shrink-0 items-center gap-1"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            draggable={false}
            onClick={onToggleSpan}
            title="Cambiar ancho entre 1 o 2 columnas"
            aria-label={`Cambiar ancho de ${widget.title}`}
            className="inline-flex h-7 items-center rounded-md border border-agro-border bg-base-subtle/50 px-2 text-[11px] font-semibold text-ink-soft transition-colors hover:bg-base-subtle hover:text-ink"
          >
            {span === "full" ? "2 cols" : "1 col"}
          </button>
          <button
            type="button"
            draggable={false}
            onClick={onMovePrev}
            disabled={!canMovePrev}
            aria-label={`Mover ${widget.title} hacia atrás`}
            title="Mover atrás"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-ink-soft transition-colors hover:border-agro-border hover:bg-base-subtle hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronRightIcon className="h-3.5 w-3.5 rotate-180" />
          </button>
          <button
            type="button"
            draggable={false}
            onClick={onMoveNext}
            disabled={!canMoveNext}
            aria-label={`Mover ${widget.title} hacia adelante`}
            title="Mover adelante"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-ink-soft transition-colors hover:border-agro-border hover:bg-base-subtle hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronRightIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            draggable={false}
            onClick={onRemove}
            aria-label={`Quitar widget ${widget.title}`}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-transparent px-2 text-xs font-medium text-ink-soft transition-colors hover:border-agro-border hover:bg-base-subtle hover:text-ink"
          >
            <XIcon className="h-3.5 w-3.5" />
            <span>Quitar</span>
          </button>
        </div>
      </div>

      <div className="pointer-events-none flex flex-1 flex-col select-none">
        {children}
      </div>
    </section>
  );
}
