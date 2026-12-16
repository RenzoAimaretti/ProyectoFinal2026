"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { DashboardLayout } from "@/components/ui/layout";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  IconTile,
  StatusBadge,
  type Tone,
} from "@/components/ui/primitives";
import { Alert } from "@/components/ui/feedback";
import {
  ArrowRightIcon,
  ChartIcon,
  CheckIcon,
  FieldIcon,
  InputsIcon,
  ProductionIcon,
  RefreshIcon,
} from "@/components/ui/icons";
import { navItems } from "@/components/ui/nav";
import { FieldTelemetryStrip } from "@/components/dashboard/field-telemetry-strip";
import {
  LABOR_BADGE_TONE,
  RECEPTION_BADGE_MAP,
  fmtDate,
  fmtHarvestAmount,
  fmtQuintalesPerHa,
  fmtTime,
  num0,
  num1,
} from "@/components/dashboard/client-dashboard-format";
import type { WeatherLotOption } from "@/components/weather/weather-widgets";
import {
  LOT_STATE_COLORS,
  LOT_STATE_LABELS,
  LOT_STATES,
  farmMapCenter,
  type LatLngTuple,
} from "@/lib/lot-map";
import {
  getClientDashboard,
  getGrainPrices,
  getLotWeather,
  getUsdOfficial,
  type ClientDashboardActivityItemDTO,
  type ClientDashboardDTO,
  type ClientDashboardLotDTO,
  type ClientDashboardTodayTaskDTO,
  type GrainPricesResponse,
  type LaborKind,
  type UsdRateResponse,
  type WeatherResponse,
} from "@/api/client";

/* ------------------------------------------------------------------ */
/* Dynamic SIG map import (Leaflet needs `window`)                     */
/* ------------------------------------------------------------------ */

const LotMap = dynamic(
  () => import("@/components/ui/lot-map").then((mod) => mod.LotMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-80 w-full animate-pulse border-t border-agro-border bg-base-subtle" />
    ),
  },
);

const NOOP_DRAFT_CHANGE = () => {};

/* ------------------------------------------------------------------ */
/* Visual mappings & timeline blocks                                   */
/* ------------------------------------------------------------------ */

const todayHeaderFmt = new Intl.DateTimeFormat("es-AR", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

const TASK_TIMELINE_META: Record<
  ClientDashboardTodayTaskDTO["status"],
  {
    label: string;
    badgeTone: Tone;
    totemClass: string;
    cardTopClass: string;
    stemClass: string;
  }
> = {
  FINALIZADA: {
    label: "Finalizada",
    badgeTone: "green",
    totemClass: "border-agro-green bg-agro-green text-white shadow-sm",
    cardTopClass: "border-t-agro-green",
    stemClass: "bg-agro-green/50",
  },
  EN_PROGRESO: {
    label: "En curso",
    badgeTone: "wheat",
    totemClass: "border-agro-ochre bg-agro-ochre/20 text-agro-wheat-dark",
    cardTopClass: "border-t-agro-ochre",
    stemClass: "bg-agro-ochre/60",
  },
  PENDIENTE: {
    label: "Pendiente",
    badgeTone: "slate",
    totemClass: "border-ink bg-card text-ink",
    cardTopClass: "border-t-ink",
    stemClass: "bg-agro-border-strong",
  },
};

const LABOR_TIMELINE_META: Record<
  LaborKind,
  { totemClass: string; cardTopClass: string; stemClass: string }
> = {
  SIEMBRA: {
    totemClass: "border-agro-green bg-agro-green text-white shadow-sm",
    cardTopClass: "border-t-agro-green",
    stemClass: "bg-agro-green/50",
  },
  PULVERIZACION: {
    totemClass: "border-agro-ochre bg-agro-ochre/20 text-agro-wheat-dark",
    cardTopClass: "border-t-agro-ochre",
    stemClass: "bg-agro-ochre/60",
  },
  FERTILIZACION: {
    totemClass: "border-ink bg-card text-ink",
    cardTopClass: "border-t-ink",
    stemClass: "bg-agro-border-strong",
  },
  COSECHA: {
    totemClass: "border-agro-earth bg-agro-earth/15 text-agro-earth-text",
    cardTopClass: "border-t-agro-earth",
    stemClass: "bg-agro-earth/60",
  },
  OTRO: {
    totemClass: "border-agro-border-strong bg-base-subtle text-ink-soft",
    cardTopClass: "border-t-agro-border-strong",
    stemClass: "bg-agro-border-strong",
  },
};

function sortTodayTimelineTasks(
  list: ClientDashboardTodayTaskDTO[],
): ClientDashboardTodayTaskDTO[] {
  return [...list].sort((a, b) => {
    const at = a.startedAt ? new Date(a.startedAt).getTime() : Number.POSITIVE_INFINITY;
    const bt = b.startedAt ? new Date(b.startedAt).getTime() : Number.POSITIVE_INFINITY;
    if (at !== bt) return at - bt;
    return a.id.localeCompare(b.id);
  });
}

function ClientTodayTimeline({
  tasks,
  hasMultipleOwnFarms,
  selectedLotId,
  onSelectLot,
}: {
  tasks: ClientDashboardTodayTaskDTO[];
  hasMultipleOwnFarms: boolean;
  selectedLotId: string | null;
  onSelectLot: (lotId: string) => void;
}) {
  const ordered = useMemo(() => sortTodayTimelineTasks(tasks), [tasks]);
  const totalCount = ordered.length;
  const completedCount = ordered.filter((t) => t.status === "FINALIZADA").length;
  const completionPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  let leadingCompletedCount = 0;
  for (const task of ordered) {
    if (task.status === "FINALIZADA") leadingCompletedCount += 1;
    else break;
  }
  const completedTrackPct =
    totalCount > 1 && leadingCompletedCount > 0
      ? Math.min(100, Math.round((leadingCompletedCount / totalCount) * 100))
      : totalCount === 1 && leadingCompletedCount === 1
        ? 100
        : 0;

  return (
    <Card className="mb-6 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agro-border px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="font-semibold text-ink">Actividades del día</h3>
            <span className="op-caption capitalize">
              {todayHeaderFmt.format(new Date())}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-ink-soft">
            {totalCount > 0
              ? `${completedCount} de ${totalCount} ${
                  totalCount === 1 ? "labor finalizada" : "labores finalizadas"
                }`
              : "No hay labores programadas para hoy ni equipos operando en curso."}
          </p>
        </div>

        <Badge tone={totalCount > 0 ? "green" : "slate"}>
          {totalCount} {totalCount === 1 ? "tarea" : "tareas"}
        </Badge>
      </div>

      {totalCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agro-border bg-base-subtle/35 px-5 py-2.5">
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-soft">
            <li className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-agro-green" aria-hidden="true" />
              Finalizada
            </li>
            <li className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-agro-ochre" aria-hidden="true" />
              En curso
            </li>
            <li className="flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full border-2 border-ink bg-card"
                aria-hidden="true"
              />
              Pendiente
            </li>
          </ul>

          <div className="flex items-center gap-2.5">
            <div className="h-1.5 w-28 overflow-hidden rounded-full bg-agro-border">
              <div
                className="h-full rounded-full bg-agro-green transition-all duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>
            <span className="op-num text-xs font-semibold text-ink">
              {completionPct}%
            </span>
          </div>
        </div>
      )}

      {totalCount === 0 ? (
        <div className="pb-4">
          <EmptyState
            icon={<ProductionIcon />}
            title="Sin tareas programadas para hoy"
            subtitle="Cuando haya labores planificadas para hoy o en ejecución sobre tus lotes aparecerán en esta línea de tiempo."
          />
        </div>
      ) : (
        <div className="op-timeline-scroll overflow-x-auto px-5 py-6">
          <div className="relative inline-flex min-w-full items-start gap-4">
            <div
              className="pointer-events-none absolute left-10 right-10 top-[2.55rem] h-0.5 bg-agro-border"
              aria-hidden="true"
            >
              {completedTrackPct > 0 && (
                <div
                  className="h-full bg-agro-green transition-all duration-300"
                  style={{ width: `${completedTrackPct}%` }}
                />
              )}
            </div>

            {ordered.map((task) => {
              const meta = TASK_TIMELINE_META[task.status];
              const isFocusedLot = selectedLotId === task.lotId;
              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => onSelectLot(task.lotId)}
                  className="group relative flex w-56 shrink-0 flex-col items-center text-left focus:outline-none"
                  title="Ver lote en el mapa"
                >
                  <div className="mb-2 flex items-center gap-1.5">
                    <span className="op-num text-xs font-semibold text-ink">
                      {fmtTime(task.startedAt)}
                    </span>
                  </div>

                  <div
                    className={`relative z-10 flex h-9 w-9 items-center justify-center rounded-full border-2 transition-transform group-hover:scale-105 ${meta.totemClass}`}
                    title={meta.label}
                  >
                    {task.status === "EN_PROGRESO" && (
                      <span
                        className="absolute inset-0 rounded-full bg-agro-ochre/35 motion-safe:animate-ping"
                        aria-hidden="true"
                      />
                    )}
                    {task.status === "FINALIZADA" ? (
                      <CheckIcon className="h-4 w-4" />
                    ) : task.status === "EN_PROGRESO" ? (
                      <span className="relative h-3 w-3 rounded-full bg-agro-ochre" />
                    ) : (
                      <span className="h-2.5 w-2.5 rounded-full bg-ink" />
                    )}
                  </div>

                  <div
                    className={`h-4 w-px ${meta.stemClass}`}
                    aria-hidden="true"
                  />

                  <div
                    className={`w-full rounded-lg border border-agro-border border-t-[3px] bg-card p-3 shadow-xs transition-colors group-hover:bg-base-subtle/40 ${meta.cardTopClass} ${
                      isFocusedLot ? "ring-1 ring-agro-green/40" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-ink">
                        {task.laborTypeName}
                      </p>
                      <Badge tone={meta.badgeTone}>{meta.label}</Badge>
                    </div>

                    <p className="mt-1 truncate text-xs text-ink-soft">
                      {hasMultipleOwnFarms ? (
                        <>
                          <span className="font-medium text-ink">{task.farmName}</span> · {task.lotName}
                        </>
                      ) : (
                        <span className="font-medium text-ink">{task.lotName}</span>
                      )}
                    </p>

                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-agro-border pt-2 text-[11px]">
                      <span className="op-label">{meta.label}</span>
                      {task.prescriptionStatus === "CON_RECETA" ? (
                        <Badge tone="green">Con receta</Badge>
                      ) : (
                        <span className="text-ink-faint">Ver en mapa</span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}

function SelectedLotTimeline({
  lot,
  activities,
  hasMultipleOwnFarms,
}: {
  lot: ClientDashboardLotDTO;
  activities: ClientDashboardActivityItemDTO[];
  hasMultipleOwnFarms: boolean;
}) {
  const ordered = useMemo(() => {
    return [...activities]
      .filter((a) => a.lotId === lot.id)
      .sort((a, b) => {
        const at = new Date(a.date).getTime();
        const bt = new Date(b.date).getTime();
        if (at !== bt) return at - bt;
        return a.id.localeCompare(b.id);
      });
  }, [activities, lot.id]);

  return (
    <div className="border-t border-agro-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agro-border bg-base-subtle/25 px-5 py-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">
            Línea de tiempo ·{" "}
            {hasMultipleOwnFarms ? `${lot.farmName} · ${lot.name}` : lot.name}
          </p>
          <p className="text-xs text-ink-soft">
            Secuencia cronológica de labores aprobadas realizadas sobre este lote.
          </p>
        </div>
        <Badge tone={ordered.length > 0 ? "green" : "slate"}>
          {ordered.length} {ordered.length === 1 ? "labor" : "labores"}
        </Badge>
      </div>

      {ordered.length === 0 ? (
        <p className="px-5 py-5 text-xs text-ink-soft">
          Este lote todavía no tiene labores aprobadas registradas en el filtro actual.
        </p>
      ) : (
        <div className="op-timeline-scroll overflow-x-auto px-5 py-5">
          <div className="relative inline-flex min-w-full items-start gap-4">
            <div
              className="pointer-events-none absolute left-10 right-10 top-[2.3rem] h-0.5 bg-agro-border"
              aria-hidden="true"
            />

            {ordered.map((act) => {
              const meta = LABOR_TIMELINE_META[act.laborKind];
              const actHarvest =
                act.harvestedKg !== null ? fmtHarvestAmount(act.harvestedKg) : null;
              const actQq = fmtQuintalesPerHa(act.yieldKgPerHa);
              return (
                <div
                  key={act.id}
                  className="relative flex w-56 shrink-0 flex-col items-center"
                >
                  <span className="op-num mb-2 text-xs font-semibold text-ink">
                    {fmtDate(act.date)}
                  </span>

                  <div
                    className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 ${meta.totemClass}`}
                    title={act.laborTypeName}
                  >
                    <CheckIcon className="h-3.5 w-3.5" />
                  </div>

                  <div
                    className={`h-3.5 w-px ${meta.stemClass}`}
                    aria-hidden="true"
                  />

                  <div
                    className={`w-full rounded-lg border border-agro-border border-t-[3px] bg-card p-3 text-left shadow-xs ${meta.cardTopClass}`}
                  >
                    <Badge tone={LABOR_BADGE_TONE[act.laborKind]}>
                      {act.laborTypeName}
                    </Badge>

                    <p className="op-num mt-2 text-xs font-medium text-ink">
                      {num1.format(act.hectares)} ha · {num1.format(act.hours)} hs
                    </p>

                    {actHarvest ? (
                      <p className="op-num mt-1 text-xs font-semibold text-agro-earth-text">
                        Cosecha: {actHarvest.value} {actHarvest.unit}
                        {actQq ? ` · ${actQq}` : ""}
                      </p>
                    ) : null}

                    {act.items.length > 0 ? (
                      <p className="mt-1.5 line-clamp-2 text-[11px] text-ink-soft">
                        {act.items
                          .map((i) => `${i.inputName}: ${num1.format(i.quantity)} ${i.unit}`)
                          .join(" · ")}
                      </p>
                    ) : null}

                    <p className="mt-2 truncate border-t border-agro-border pt-1.5 text-[11px] text-ink-faint">
                      {act.companyName}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Loading skeleton                                                    */
/* ------------------------------------------------------------------ */

function ClientDashboardSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-5">
      <div className="op-plate px-5 py-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="skeleton h-3 w-36" />
            <div className="skeleton h-7 w-64" />
            <div className="skeleton h-4 w-80" />
          </div>
          <div className="flex gap-3">
            <div className="skeleton h-10 w-32" />
            <div className="skeleton h-10 w-32" />
          </div>
        </div>
      </div>

      <div className="op-plate grid grid-cols-1 gap-4 p-4 lg:grid-cols-3">
        <div className="skeleton h-12 w-full" />
        <div className="skeleton h-12 w-full" />
        <div className="skeleton h-12 w-full" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="op-plate p-4">
            <div className="skeleton h-3 w-24" />
            <div className="skeleton mt-3 h-8 w-28" />
            <div className="skeleton mt-2 h-3 w-32" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,0.85fr)]">
        <div className="op-plate h-[28rem]" />
        <div className="space-y-5">
          <div className="op-plate h-56" />
          <div className="op-plate h-48" />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Subcomponents                                                       */
/* ------------------------------------------------------------------ */

function ClientKpiTile({
  label,
  value,
  unit,
  hint,
  tone = "default",
  icon,
}: {
  label: string;
  value: string;
  unit?: string;
  hint: string;
  tone?: "default" | "field" | "signal";
  icon: React.ReactNode;
}) {
  const accentBorder =
    tone === "field"
      ? "border-t-[3px] border-t-agro-green"
      : tone === "signal"
        ? "border-t-[3px] border-t-agro-earth"
        : "border-t-[3px] border-t-agro-border-strong";

  const iconTone: Tone =
    tone === "field" ? "green" : tone === "signal" ? "earth" : "slate";

  const hintClass =
    tone === "field"
      ? "op-field-text"
      : tone === "signal"
        ? "op-signal-text"
        : "text-ink-soft";

  return (
    <div
      className={`op-plate flex flex-col justify-between p-4 shadow-card transition-shadow hover:shadow-card-hover ${accentBorder}`}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="op-label pt-0.5">{label}</p>
        <IconTile tone={iconTone} className="h-9 w-9 rounded-lg">
          {icon}
        </IconTile>
      </div>
      <div className="mt-2">
        <p className="op-num text-3xl font-bold leading-none text-ink">
          {value}
          {unit ? (
            <span className="ml-1 text-sm font-medium text-ink-faint">{unit}</span>
          ) : null}
        </p>
        <p className={`mt-2 text-xs font-medium ${hintClass}`}>{hint}</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Client Portal Main Dashboard                                        */
/* ------------------------------------------------------------------ */

export function ClientPortalDashboard() {
  const [dashboard, setDashboard] = useState<ClientDashboardDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const [farmFilter, setFarmFilter] = useState("");
  const [campaignFilter, setCampaignFilter] = useState("");
  const [mapFarmId, setMapFarmId] = useState("");
  const [selectedLotId, setSelectedLotId] = useState<string | null>(null);

  // Compact external telemetry & market strip
  const [weather, setWeather] = useState<WeatherResponse | null>(null);
  const [selectedWeatherLotId, setSelectedWeatherLotId] = useState<string | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [usdRate, setUsdRate] = useState<UsdRateResponse | null>(null);
  const [grainPrices, setGrainPrices] = useState<GrainPricesResponse | null>(null);
  const [marketLoading, setMarketLoading] = useState(true);
  const [telemetryVersion, setTelemetryVersion] = useState(0);

  const handleFarmChange = useCallback((nextFarmId: string) => {
    setLoading(true);
    setError(null);
    setFarmFilter(nextFarmId);
    setMapFarmId("");
  }, []);

  const handleCampaignChange = useCallback((nextCampaign: string) => {
    setLoading(true);
    setError(null);
    setCampaignFilter(nextCampaign);
  }, []);

  const handleRefresh = useCallback(() => {
    setLoading(true);
    setError(null);
    setWeatherLoading(true);
    setWeatherError(null);
    setMarketLoading(true);
    setVersion((v) => v + 1);
    setTelemetryVersion((v) => v + 1);
  }, []);

  const handleWeatherLotChange = useCallback((lotId: string) => {
    setWeatherLoading(true);
    setWeatherError(null);
    setSelectedWeatherLotId(lotId);
  }, []);

  // Load client dashboard read model
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const data = await getClientDashboard({
          farmId: farmFilter || undefined,
          campaign: campaignFilter || undefined,
        });
        if (!alive) return;

        setDashboard(data);
        setSelectedLotId((prev) =>
          prev && data.lots.some((l) => l.id === prev)
            ? prev
            : (data.lots[0]?.id ?? null),
        );

        const geoLots = data.lots.filter((l) =>
          Boolean(l.polygon || (l.coords && l.coords.trim())),
        );
        if (geoLots.length === 0) {
          setSelectedWeatherLotId(null);
          setWeather(null);
          setWeatherError("Tus lotes todavía no tienen polígonos ni coordenadas cargadas.");
          setWeatherLoading(false);
        } else {
          setSelectedWeatherLotId((prev) =>
            prev && geoLots.some((l) => l.id === prev) ? prev : geoLots[0].id,
          );
        }
      } catch {
        if (!alive) return;
        setError(
          "No se pudo cargar el resumen de tu campo. Revisá tu conexión e intentá nuevamente.",
        );
        setWeatherLoading(false);
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [farmFilter, campaignFilter, version]);

  // Load USD & BCR grain board independently
  useEffect(() => {
    let alive = true;
    (async () => {
      const [usdRes, grainsRes] = await Promise.allSettled([
        getUsdOfficial(),
        getGrainPrices(),
      ]);
      if (!alive) return;
      if (usdRes.status === "fulfilled") setUsdRate(usdRes.value);
      if (grainsRes.status === "fulfilled") setGrainPrices(grainsRes.value);
      setMarketLoading(false);
    })();

    return () => {
      alive = false;
    };
  }, [telemetryVersion]);

  // Load weather for the selected geo-located lot
  useEffect(() => {
    if (!selectedWeatherLotId) return;
    let alive = true;
    (async () => {
      try {
        const resolved = await getLotWeather(selectedWeatherLotId);
        if (!alive) return;
        setWeather(resolved);
        setWeatherError(null);
      } catch {
        if (!alive) return;
        setWeather(null);
        setWeatherError("No se pudo cargar el clima de este lote en este momento.");
      } finally {
        if (alive) setWeatherLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [selectedWeatherLotId, telemetryVersion]);

  const weatherLots: WeatherLotOption[] = useMemo(() => {
    if (!dashboard) return [];
    return dashboard.lots
      .filter((l) => Boolean(l.polygon || (l.coords && l.coords.trim())))
      .map((l) => ({ id: l.id, name: l.name }));
  }, [dashboard]);

  const singleFarm =
    dashboard && dashboard.farms.length === 1 ? dashboard.farms[0] : null;
  const hasMultipleOwnFarms = Boolean(dashboard && dashboard.farms.length > 1);

  // The map always frames one field at a time, even when the dashboard scope
  // covers every farm of the client. The selector picks which one.
  const mapFarms = dashboard?.farms ?? [];
  const activeMapFarm = useMemo(
    () => mapFarms.find((farm) => farm.id === mapFarmId) ?? mapFarms[0] ?? null,
    [mapFarms, mapFarmId],
  );
  const visibleLots = useMemo(() => {
    if (!dashboard) return [];
    if (!activeMapFarm) return dashboard.lots;
    return dashboard.lots.filter((lot) => lot.farmId === activeMapFarm.id);
  }, [dashboard, activeMapFarm]);

  const visibleLotStateCounts = useMemo(() => {
    const counts: Partial<Record<(typeof LOT_STATES)[number], number>> = {};
    for (const state of LOT_STATES) counts[state] = 0;
    for (const lot of visibleLots) counts[lot.state] = (counts[lot.state] ?? 0) + 1;
    return counts;
  }, [visibleLots]);

  const handleMapFarmChange = useCallback(
    (nextFarmId: string) => {
      setMapFarmId(nextFarmId);
      const nextLots =
        dashboard?.lots.filter((lot) => lot.farmId === nextFarmId) ?? [];
      setSelectedLotId(nextLots[0]?.id ?? null);
    },
    [dashboard],
  );

  const handleSelectLot = useCallback(
    (lotId: string) => {
      setSelectedLotId(lotId);
      const lot = dashboard?.lots.find((candidate) => candidate.id === lotId);
      if (lot && activeMapFarm && lot.farmId !== activeMapFarm.id) {
        setMapFarmId(lot.farmId);
      }
    },
    [dashboard, activeMapFarm],
  );

  const selectedLot: ClientDashboardLotDTO | null = useMemo(() => {
    if (!dashboard || visibleLots.length === 0) return null;
    return visibleLots.find((l) => l.id === selectedLotId) ?? visibleLots[0];
  }, [dashboard, visibleLots, selectedLotId]);

  const selectedFarmCenter: LatLngTuple = useMemo(() => {
    if (!dashboard) return [-33.4, -62.3];
    return farmMapCenter(activeMapFarm?.location ?? null) ?? [-33.4, -62.3];
  }, [dashboard, activeMapFarm]);

  if (loading && !dashboard) {
    return (
      <DashboardLayout
        title="Panel principal"
        sidebarItems={navItems}
        breadcrumb="Portal de auditoría y trazabilidad"
      >
        <p role="status" className="sr-only">
          Cargando resumen de tu campo…
        </p>
        <ClientDashboardSkeleton />
      </DashboardLayout>
    );
  }

  if (error && !dashboard) {
    return (
      <DashboardLayout
        title="Panel principal"
        sidebarItems={navItems}
        breadcrumb="Portal de auditoría y trazabilidad"
      >
        <Card className="p-6">
          <Alert tone="error" title="No se pudo cargar tu panel">
            {error}
          </Alert>
          <div className="mt-4">
            <Button variant="secondary" onClick={handleRefresh}>
              <RefreshIcon className="h-4 w-4" />
              Reintentar
            </Button>
          </div>
        </Card>
      </DashboardLayout>
    );
  }

  const summary = dashboard?.summary;
  const harvestDisplay = fmtHarvestAmount(summary?.totalHarvestedKg ?? 0);
  const avgYieldQq = fmtQuintalesPerHa(summary?.avgYieldKgPerHa);
  const sownPct =
    summary && summary.totalSurfaceHa > 0
      ? Math.round((summary.sownHectares / summary.totalSurfaceHa) * 100)
      : 0;
  const topCropHint =
    dashboard && dashboard.cropBreakdown.length > 0
      ? dashboard.cropBreakdown
          .slice(0, 2)
          .map((c) => `${c.crop} (${num0.format(c.totalAreaHa)} ha)`)
          .join(" · ")
      : "Sin cultivos asignados";

  const selectedLotHarvest =
    selectedLot && selectedLot.harvestedKg > 0
      ? fmtHarvestAmount(selectedLot.harvestedKg)
      : null;
  const selectedLotQq = selectedLot
    ? fmtQuintalesPerHa(selectedLot.yieldKgPerHa)
    : null;

  return (
    <DashboardLayout
      title="Panel principal"
      sidebarItems={navItems}
      breadcrumb="Portal de auditoría y trazabilidad"
    >
      {/* 1. Refined Header Plate + Scope Filters */}
      <section className="op-plate mb-4 flex flex-wrap items-end justify-between gap-4 border-l-4 border-l-agro-green px-5 py-4 shadow-card">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="op-label">
              Portal del productor · {dashboard?.client.name ?? "Mi establecimiento"}
            </p>
            {singleFarm?.location ? (
              <Badge tone="green">{singleFarm.location}</Badge>
            ) : null}
          </div>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink">
            {singleFarm ? singleFarm.name : "Resumen operativo"}
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-soft">
            Seguí el mapa SIG de tus lotes, los indicadores de campaña, las labores de hoy y tus ingresos de insumos.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          {hasMultipleOwnFarms && dashboard ? (
            <label className="flex flex-col gap-1">
              <span className="op-label">Mis establecimientos</span>
              <select
                aria-label="Filtrar por establecimiento"
                value={farmFilter}
                onChange={(e) => handleFarmChange(e.target.value)}
                disabled={loading}
                className="op-input min-w-[11rem]"
              >
                <option value="">Todos mis campos</option>
                {dashboard.farms.map((farm) => (
                  <option key={farm.id} value={farm.id}>
                    {farm.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {dashboard && dashboard.campaigns.length > 0 ? (
            <label className="flex flex-col gap-1">
              <span className="op-label">Campaña</span>
              <select
                aria-label="Filtrar por campaña"
                value={campaignFilter}
                onChange={(e) => handleCampaignChange(e.target.value)}
                disabled={loading}
                className="op-input min-w-[9rem]"
              >
                <option value="">Todas</option>
                {dashboard.campaigns.map((camp) => (
                  <option key={camp} value={camp}>
                    {camp}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="op-btn"
            aria-busy={loading}
          >
            <RefreshIcon className="h-4 w-4" />
            {loading ? "Actualizando…" : "Actualizar"}
          </button>

          <Link href="/dashboard/metricas" className="op-btn op-btn--primary">
            <ChartIcon className="h-4 w-4" />
            Métricas
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {error ? (
        <Alert
          tone="warning"
          title="Actualización incompleta"
          className="mb-4"
          onDismiss={() => setError(null)}
        >
          {error}
        </Alert>
      ) : null}

      {/* 2. Weather & Market Telemetry Strip */}
      <FieldTelemetryStrip
        weather={weather}
        weatherLoading={weatherLoading}
        weatherError={weatherError}
        lots={weatherLots}
        selectedLotId={selectedWeatherLotId}
        onLotChange={handleWeatherLotChange}
        usdRate={usdRate}
        grainPrices={grainPrices}
        marketLoading={marketLoading}
        showDetailsAnchor={false}
      />

      {/* 3. Polished 4-Tile KPI Strip */}
      <section
        aria-label="Indicadores clave de campaña"
        className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <ClientKpiTile
          label="Superficie sembrada"
          value={num1.format(summary?.sownHectares ?? 0)}
          unit="ha"
          hint={
            summary && summary.totalSurfaceHa > 0
              ? `${sownPct}% de ${num1.format(summary.totalSurfaceHa)} ha · ${topCropHint}`
              : topCropHint
          }
          tone="field"
          icon={<FieldIcon className="h-4 w-4" />}
        />

        <ClientKpiTile
          label="Total cosechado"
          value={harvestDisplay.value}
          unit={harvestDisplay.unit}
          hint={
            summary && summary.totalHarvestedKg > 0
              ? `${avgYieldQq ? `${avgYieldQq} (${num0.format(summary.avgYieldKgPerHa ?? 0)} kg/ha)` : ""} · ${num1.format(summary.harvestedHectares)} ha`
              : "Sin cosechas aprobadas en el filtro"
          }
          tone={summary && summary.totalHarvestedKg > 0 ? "field" : "default"}
          icon={<ChartIcon className="h-4 w-4" />}
        />

        <ClientKpiTile
          label="Actividades de hoy"
          value={String(summary?.todayTasksCount ?? 0)}
          hint={
            summary && summary.inProgressTasksCount > 0
              ? `${summary.inProgressTasksCount} en curso ahora`
              : `${summary?.approvedReportsCount ?? 0} partes aprobados en el período`
          }
          tone={summary && summary.inProgressTasksCount > 0 ? "signal" : "default"}
          icon={<ProductionIcon className="h-4 w-4" />}
        />

        <ClientKpiTile
          label="Estado de insumos"
          value={
            summary && summary.lowOrMissingInputsCount > 0
              ? String(summary.lowOrMissingInputsCount)
              : "Al día"
          }
          unit={summary && summary.lowOrMissingInputsCount > 0 ? "faltantes" : undefined}
          hint={
            summary && summary.pendingReceptionsCount > 0
              ? `${summary.pendingReceptionsCount} ${
                  summary.pendingReceptionsCount === 1
                    ? "recepción pendiente"
                    : "recepciones pendientes"
                }`
              : `${dashboard?.receptions.validatedCount ?? 0} recepciones validadas`
          }
          tone={summary && summary.lowOrMissingInputsCount > 0 ? "signal" : "field"}
          icon={<InputsIcon className="h-4 w-4" />}
        />
      </section>

      {/* 4. Full-Width Horizontal Timeline of Today's Field Activities */}
      <ClientTodayTimeline
        tasks={dashboard?.todayTasks ?? []}
        hasMultipleOwnFarms={hasMultipleOwnFarms}
        selectedLotId={selectedLot?.id ?? null}
        onSelectLot={handleSelectLot}
      />

      {/* 5. Hero 2-Column SIG Map + Operational Sidebar */}
      <section className="mb-6 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,0.85fr)]">
        {/* Left: SIG Map with synced lot summary strip */}
        <Card className="flex flex-col overflow-hidden">
          <CardHeader
            title="Mapa SIG de tus lotes"
            subtitle="Elegí un campo y tocá cualquier lote en el mapa o en el listado lateral para consultar cultivo, rinde y estado."
            action={
              mapFarms.length > 1 ? (
                <label className="flex flex-col gap-1">
                  <span className="op-label">Campo</span>
                  <select
                    aria-label="Elegir campo para ver en el mapa"
                    value={activeMapFarm?.id ?? ""}
                    onChange={(e) => handleMapFarmChange(e.target.value)}
                    className="op-input min-w-[11rem]"
                  >
                    {mapFarms.map((farm) => (
                      <option key={farm.id} value={farm.id}>
                        {farm.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null
            }
          />

          <LotMap
            lots={visibleLots}
            selectedLotId={selectedLot?.id ?? null}
            onSelectLot={handleSelectLot}
            farmId={activeMapFarm?.id ?? "all"}
            fallbackCenter={selectedFarmCenter}
            editing={false}
            draft={[]}
            onDraftChange={NOOP_DRAFT_CHANGE}
            emptyLabel="Todavía no hay lotes delimitados con polígono en este alcance."
          />

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-agro-border bg-base-subtle/35 px-5 py-2.5 text-xs text-ink-soft">
            {LOT_STATES.map((state) => (
              <span key={state} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-sm ring-1 ring-black/10"
                  style={{ backgroundColor: LOT_STATE_COLORS[state] }}
                />
                <span>{LOT_STATE_LABELS[state]}</span>
                <span className="op-num font-semibold text-ink">
                  ({visibleLotStateCounts[state] ?? 0})
                </span>
              </span>
            ))}
          </div>

          {selectedLot ? (
            <div className="bg-base-subtle/20 px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-ink">
                  {hasMultipleOwnFarms
                    ? `${selectedLot.farmName} · ${selectedLot.name}`
                    : selectedLot.name}
                </p>
                <Badge tone={selectedLot.active ? "green" : "slate"}>
                  {LOT_STATE_LABELS[selectedLot.state]}
                </Badge>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <dt className="op-label">Superficie</dt>
                  <dd className="op-num mt-0.5 text-sm font-semibold text-ink">
                    {num1.format(selectedLot.area)} ha
                  </dd>
                  {selectedLot.sownHectares > 0 ? (
                    <dd className="op-num text-xs text-ink-soft">
                      {num1.format(selectedLot.sownHectares)} ha sembradas
                    </dd>
                  ) : null}
                </div>

                <div>
                  <dt className="op-label">Cultivo</dt>
                  <dd className="mt-0.5 text-sm font-semibold text-ink">
                    {selectedLot.crop ?? "Sin asignar"}
                  </dd>
                  {selectedLot.campaign ? (
                    <dd className="text-xs text-ink-soft">{selectedLot.campaign}</dd>
                  ) : null}
                </div>

                <div>
                  <dt className="op-label">Cosecha</dt>
                  <dd className="op-num mt-0.5 text-sm font-semibold text-ink">
                    {selectedLotHarvest
                      ? `${selectedLotHarvest.value} ${selectedLotHarvest.unit}`
                      : "Sin cosecha"}
                  </dd>
                  {selectedLotQq ? (
                    <dd className="op-num text-xs text-ink-soft">{selectedLotQq}</dd>
                  ) : null}
                </div>

                <div>
                  <dt className="op-label">Última labor</dt>
                  <dd className="mt-0.5 truncate text-sm font-semibold text-ink">
                    {selectedLot.lastLaborName ?? "Sin registros"}
                  </dd>
                  {selectedLot.lastActivityDate ? (
                    <dd className="op-num text-xs text-ink-soft">
                      {fmtDate(selectedLot.lastActivityDate)}
                    </dd>
                  ) : null}
                </div>
              </dl>
            </div>
          ) : (
            <div className="px-5 py-4 text-xs text-ink-soft">
              Sin lotes disponibles en este filtro.
            </div>
          )}

          {selectedLot ? (
            <SelectedLotTimeline
              lot={selectedLot}
              activities={dashboard?.recentActivities ?? []}
              hasMultipleOwnFarms={hasMultipleOwnFarms}
            />
          ) : null}
        </Card>

        {/* Right: Synced Lots List + Receptions + Metrics Callout */}
        <div className="flex flex-col gap-5">
          {/* Synced Lot Selector */}
          <Card className="overflow-hidden">
            <CardHeader
              title="Tus lotes"
              subtitle="Elegí un lote para enfocarlo en el mapa y ver su línea de tiempo."
              action={
                <Badge tone="slate">
                  {visibleLots.length}{" "}
                  {visibleLots.length === 1 ? "lote" : "lotes"}
                </Badge>
              }
            />
            {!dashboard || visibleLots.length === 0 ? (
              <EmptyState
                icon={<FieldIcon />}
                title="Sin lotes en este alcance"
                subtitle="Cambiá el filtro de campo o campaña para ver tus lotes."
              />
            ) : (
              <ul className="max-h-60 divide-y divide-agro-border overflow-y-auto">
                {visibleLots.map((lot) => {
                  const isSelected = selectedLot?.id === lot.id;
                  return (
                    <li key={lot.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectLot(lot.id)}
                        className={`flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-sm transition-colors ${
                          isSelected
                            ? "bg-agro-green/10 ring-1 ring-inset ring-agro-green/25"
                            : "hover:bg-base-subtle/60"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-ink">
                            {hasMultipleOwnFarms ? `${lot.farmName} · ${lot.name}` : lot.name}
                          </p>
                          <p className="op-num truncate text-xs text-ink-soft">
                            {lot.crop ?? "Sin cultivo"} · {num1.format(lot.area)} ha
                          </p>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-ink">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: LOT_STATE_COLORS[lot.state] }}
                          />
                          {LOT_STATE_LABELS[lot.state]}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* Recent Input Receptions */}
          <Card className="overflow-hidden">
            <CardHeader
              title="Últimas recepciones"
              subtitle="Ingresos y remitos de insumos recientes."
              action={
                <Link href="/dashboard/insumos" className="op-btn op-btn--quiet">
                  Ir a Insumos <ArrowRightIcon className="h-4 w-4" />
                </Link>
              }
            />
            {!dashboard || dashboard.receptions.recent.length === 0 ? (
              <EmptyState
                icon={<InputsIcon />}
                title="Sin recepciones"
                subtitle="Tus ingresos de mercadería aparecerán acá."
              />
            ) : (
              <ul className="divide-y divide-agro-border">
                {dashboard.receptions.recent.slice(0, 4).map((rec) => (
                  <li
                    key={rec.id}
                    className="flex items-center justify-between gap-3 px-5 py-3 text-sm"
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
          </Card>

          {/* Customizable Metrics CTA */}
          <div className="op-plate flex flex-wrap items-center justify-between gap-4 border-l-4 border-l-agro-green p-4 shadow-card">
            <div className="min-w-0 flex-1">
              <p className="op-label">Métricas personalizadas</p>
              <p className="mt-1 text-sm font-semibold text-ink">
                Armá tu tablero de gráficos a medida
              </p>
              <p className="mt-0.5 text-xs text-ink-soft">
                Elegí qué gráficos y estadísticas ver: cultivos, rinde por lote, horas, stock y clima.
              </p>
            </div>
            <Link href="/dashboard/metricas" className="op-btn op-btn--primary shrink-0">
              <ChartIcon className="h-4 w-4" />
              Abrir métricas
            </Link>
          </div>
        </div>
      </section>
    </DashboardLayout>
  );
}
