"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { DashboardLayout } from "@/components/ui/layout";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconTile,
  StatusBadge,
  TabButton,
  type Tone,
} from "@/components/ui/primitives";
import { isClientRole, navItems } from "@/components/ui/nav";
import { useAuth } from "@/components/ui/auth";
import { Pager, usePagination } from "@/components/ui/pagination";
import { DailyReportReviewDrawer } from "@/components/reviews/daily-report-review-drawer";
import {
  ApiError,
  listDailyReports,
  type DailyReportDTO,
  type DailyReportStatus,
} from "@/api/client";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

type StatusFilter = DailyReportStatus | "TODOS";

const TABS: { id: StatusFilter; label: string }[] = [
  { id: "PENDIENTE_APROBACION", label: "Pendientes" },
  { id: "APROBADO", label: "Aprobados" },
  { id: "RECHAZADO", label: "Rechazados" },
  { id: "TODOS", label: "Todos" },
];

const rowTone: Record<DailyReportStatus, Tone> = {
  PENDIENTE_APROBACION: "wheat",
  APROBADO: "green",
  RECHAZADO: "earth",
};

const dateFmt = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value.slice(0, 10) : dateFmt.format(d);
}

function fmtNumber(value: number | null | undefined): string {
  return typeof value === "number" ? value.toLocaleString("es-AR") : "—";
}

type ActionFeedback = { message: string; refresh: boolean };

function describeError(err: unknown): ActionFeedback {
  if (err instanceof ApiError) {
    if (err.code === "INSUFFICIENT_STOCK") {
      const body = (err.body ?? null) as {
        message?: string;
        required?: number;
        available?: number;
      } | null;
      const detail =
        body && typeof body.required === "number" && typeof body.available === "number"
          ? `se requieren ${fmtNumber(body.required)} y hay ${fmtNumber(body.available)} disponibles.`
          : body?.message ?? "el stock del cliente no alcanza para aprobar este parte.";
      return { message: `Stock insuficiente: ${detail}`, refresh: false };
    }
    if (err.status === 409) {
      return { message: "El parte ya fue resuelto por otra persona.", refresh: true };
    }
    if (err.status === 404) {
      return { message: "El parte ya no existe o fue eliminado.", refresh: true };
    }
    if (err.status === 401) {
      return { message: "Tu sesión expiró. Volvé a iniciar sesión.", refresh: false };
    }
    return { message: `No se pudo completar la acción (código ${err.status}).`, refresh: false };
  }
  return { message: "Ocurrió un error inesperado. Intentá nuevamente.", refresh: false };
}

/* ------------------------------------------------------------------ */
/* Icons                                                               */
/* ------------------------------------------------------------------ */

function WarningIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
      />
    </svg>
  );
}

function InboxIcon() {
  return (
    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M2.25 13.5h3.86a2.25 2.25 0 012.012 1.244l.256.512a2.25 2.25 0 002.013 1.244h3.218a2.25 2.25 0 002.013-1.244l.256-.512a2.25 2.25 0 012.013-1.244h3.859m-19.5.338V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18v-4.162c0-.224-.034-.447-.1-.661L19.24 5.338a2.25 2.25 0 00-2.15-1.588H6.911a2.25 2.25 0 00-2.15 1.588L2.35 13.177a2.25 2.25 0 00-.1.661z"
      />
    </svg>
  );
}

function ClipboardIcon() {
  return (
    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 12h6m-6 3h6m2.25-9.75h.008v.008h-.008V5.25zm0 0H15a3 3 0 01-3 3H9a3 3 0 01-3-3H4.5A2.25 2.25 0 002.25 7.5v10.5A2.25 2.25 0 004.5 20.25h15a2.25 2.25 0 002.25-2.25V7.5A2.25 2.25 0 0019.5 5.25h-1.5z"
      />
    </svg>
  );
}

function ListSkeleton() {
  return (
    <ul className="divide-y divide-agro-border">
      {Array.from({ length: 4 }).map((_, i) => (
        <li key={i} className="flex items-center gap-4 px-5 py-4">
          <div className="skeleton h-11 w-11 rounded-xl" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-4 w-1/3" />
            <div className="skeleton h-3 w-1/4" />
          </div>
          <div className="skeleton h-6 w-20 rounded-full" />
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function BandejaAprobacionPage() {
  const { user } = useAuth();
  const esAdmin = !isClientRole(user?.role);

  const [reports, setReports] = useState<DailyReportDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("PENDIENTE_APROBACION");
  const [dateFilter, setDateFilter] = useState("");
  const [query, setQuery] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setReports(await listDailyReports());
    } catch (err) {
      setLoadError(describeError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial load. State is only written after the await, so the effect does
    // not trigger synchronous cascading renders.
    let alive = true;
    (async () => {
      try {
        const data = await listDailyReports();
        if (alive) setReports(data);
      } catch (err) {
        if (alive) setLoadError(describeError(err).message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reports.filter((r) => {
      if (dateFilter && (r.date ?? "").slice(0, 10) !== dateFilter) return false;
      if (!q) return true;
      const haystack = [
        r.operatorName,
        r.farmName,
        r.lotName,
        r.laborTypeName,
        r.clientName,
        r.companyName,
        ...(r.items ?? []).map((i) => i.inputName),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [reports, dateFilter, query]);

  const counts = useMemo(() => {
    const base: Record<DailyReportStatus, number> = {
      PENDIENTE_APROBACION: 0,
      APROBADO: 0,
      RECHAZADO: 0,
    };
    for (const r of searched) base[r.status] += 1;
    return base;
  }, [searched]);

  const visible = useMemo(
    () => (statusFilter === "TODOS" ? searched : searched.filter((r) => r.status === statusFilter)),
    [searched, statusFilter],
  );

  const reportPage = usePagination(visible);

  const tabCount = (id: StatusFilter): number =>
    id === "TODOS" ? searched.length : counts[id];

  const emptyTitle =
    reports.length === 0 ? "Todavía no hay partes de trabajo" : "Sin resultados para estos filtros";
  const emptySubtitle =
    reports.length === 0
      ? "Los partes cargados desde el móvil aparecerán acá para su aprobación."
      : "Probá cambiar el estado, la fecha o el texto de búsqueda.";

  return (
    <DashboardLayout
      title="Bandeja de Aprobación"
      sidebarItems={navItems}
      breadcrumb="Revisión y aprobación de partes de trabajo"
    >
      {/* Command header */}
      <section className="op-plate mb-5 flex flex-wrap items-end justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <p className="op-label">Revisión de partes</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink">
            Bandeja de Aprobación
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-soft">
            Partes de labor cargados desde el móvil, listos para revisar y resolver.
          </p>
        </div>
        <div className="text-right">
          {loading ? (
            <div className="skeleton ml-auto h-8 w-12" aria-hidden="true" />
          ) : (
            <p
              className={`op-num text-3xl font-bold leading-none ${
                counts.PENDIENTE_APROBACION > 0 ? "op-signal-text" : "text-ink"
              }`}
            >
              {counts.PENDIENTE_APROBACION}
            </p>
          )}
          <p className="op-label mt-1">Pendientes</p>
        </div>
      </section>

      {/* Filters */}
      <Card className="mb-5 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap gap-1 rounded-lg bg-base-subtle p-1 ring-1 ring-inset ring-agro-border">
            {TABS.map((tab) => (
              <TabButton
                key={tab.id}
                active={statusFilter === tab.id}
                onClick={() => setStatusFilter(tab.id)}
              >
                {tab.label}
                <span
                  className={`op-num ml-1.5 rounded-full px-1.5 py-0.5 text-xs font-bold ${
                    statusFilter === tab.id
                      ? "bg-ink text-card"
                      : "bg-card text-ink-faint ring-1 ring-inset ring-agro-border"
                  }`}
                >
                  {tabCount(tab.id)}
                </span>
              </TabButton>
            ))}
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filtrar por fecha"
              className="op-input"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar operario, lote, labor…"
              aria-label="Buscar partes"
              className="op-input w-56"
            />
            <Button variant="secondary" onClick={() => void load()} disabled={loading}>
              {loading ? "Actualizando…" : "Actualizar"}
            </Button>
          </div>
        </div>
      </Card>

      {/* Reports list */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agro-border px-5 py-4">
          <div>
            <h3 className="font-semibold text-ink">Partes de trabajo</h3>
            <p className="text-sm text-ink-soft">
              {visible.length} {visible.length === 1 ? "parte" : "partes"} en esta vista
            </p>
          </div>
          <Badge tone={counts.PENDIENTE_APROBACION > 0 ? "wheat" : "green"}>
            {counts.PENDIENTE_APROBACION} pendientes
          </Badge>
        </div>

        {loading ? (
          <ListSkeleton />
        ) : loadError ? (
          <div role="alert" className="flex flex-col items-center gap-3 px-6 py-10 text-center">
            <span className="text-agro-earth-dark">
              <WarningIcon className="h-6 w-6" />
            </span>
            <p className="text-sm font-medium text-agro-earth-dark">{loadError}</p>
            <Button variant="secondary" onClick={() => void load()}>
              Reintentar
            </Button>
          </div>
        ) : visible.length === 0 ? (
          <EmptyState icon={<InboxIcon />} title={emptyTitle} subtitle={emptySubtitle} />
        ) : (
          <ul className="divide-y divide-agro-border">
            {reportPage.rows.map((r) => (
              <li key={r.id} className="stagger-item">
                <button
                  type="button"
                  onClick={() => setSelectedId(r.id)}
                  className="grid w-full grid-cols-12 items-center gap-3 px-5 py-4 text-left transition-colors hover:bg-base-subtle"
                >
                  <div className="col-span-12 flex items-center gap-3 md:col-span-4">
                    <IconTile tone={rowTone[r.status]} className="h-10 w-10">
                      <ClipboardIcon />
                    </IconTile>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{r.laborTypeName}</p>
                      <p className="truncate text-xs text-ink-faint">{r.operatorName}</p>
                    </div>
                  </div>

                  <div className="col-span-6 md:col-span-3">
                    <p className="truncate text-sm text-ink">{r.farmName}</p>
                    <p className="truncate text-xs text-ink-faint">{r.lotName}</p>
                  </div>

                  <div className="col-span-6 md:col-span-2">
                    <p className="text-sm text-ink">{fmtDate(r.date)}</p>
                    <p className="text-xs text-ink-faint">
                      {fmtNumber(r.hectares)} ha · {fmtNumber(r.hours)} hs
                    </p>
                  </div>

                  <div className="col-span-12 flex items-center justify-between gap-2 md:col-span-3 md:justify-end">
                    {esAdmin && (
                      <span className="truncate text-xs text-ink-faint">{r.clientName}</span>
                    )}
                    <StatusBadge status={r.status} />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
        <Pager {...reportPage} loading={loading} />
      </Card>

      {/* Master-detail: notebook viewer */}
      <DailyReportReviewDrawer
        reportId={selectedId}
        canResolve={esAdmin}
        closeOnResolve={false}
        onClose={() => setSelectedId(null)}
        onResolved={() => void load()}
      />
    </DashboardLayout>
  );
}
