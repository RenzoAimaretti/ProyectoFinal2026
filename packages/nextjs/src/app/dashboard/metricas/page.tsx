"use client";

import { useCallback, useEffect, useMemo, useState, type DragEvent } from "react";
import { DashboardLayout } from "@/components/ui/layout";
import { Badge, Button, Card, Drawer, EmptyState } from "@/components/ui/primitives";
import { Alert } from "@/components/ui/feedback";
import { useAuth } from "@/components/ui/auth";
import { navItems } from "@/components/ui/nav";
import { Pager, usePagination } from "@/components/ui/pagination";
import {
  ChartIcon,
  DownloadIcon,
  EditIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  XIcon,
} from "@/components/ui/icons";
import {
  CLIENT_METRIC_WIDGETS,
  CLIENT_METRIC_WIDGET_MAP,
  DEFAULT_CLIENT_METRIC_LAYOUT,
  METRIC_CATEGORY_LABELS,
  MetricWidgetFrame,
  loadSavedMetricLayout,
  saveMetricLayout,
  type ClientMetricWidgetId,
  type MetricWidgetCategory,
  type MetricWidgetDefinition,
  type MetricWidgetRenderContext,
  type SavedMetricWidgetItem,
} from "@/components/metrics/client-metrics-registry";
import { ClientMetricsPdfModal } from "@/components/metrics/client-metrics-pdf-modal";
import {
  getClientDashboard,
  getGrainPrices,
  type ClientDashboardDTO,
  type GrainPricesResponse,
} from "@/api/client";

type CategoryFilter = "todas" | MetricWidgetCategory;

const CATEGORY_TABS: { id: CategoryFilter; label: string }[] = [
  { id: "todas", label: "Todas" },
  { id: "produccion", label: METRIC_CATEGORY_LABELS.produccion },
  { id: "lotes", label: METRIC_CATEGORY_LABELS.lotes },
  { id: "insumos", label: METRIC_CATEGORY_LABELS.insumos },
  { id: "mercado", label: METRIC_CATEGORY_LABELS.mercado },
];

function MetricsSkeleton() {
  return (
    <div aria-hidden="true" className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="op-plate h-80 p-5">
          <div className="skeleton h-4 w-40" />
          <div className="skeleton mt-3 h-3 w-64" />
          <div className="skeleton mt-6 h-48 w-full" />
        </div>
      ))}
    </div>
  );
}

function ClientMetricsBoard({ userId }: { userId: string }) {
  const [layout, setLayout] = useState<SavedMetricWidgetItem[]>(() =>
    loadSavedMetricLayout(userId),
  );
  const [editMode, setEditMode] = useState(false);
  const [draggedId, setDraggedId] = useState<ClientMetricWidgetId | null>(null);
  const [dragOver, setDragOver] = useState<{
    id: ClientMetricWidgetId;
    position: "before" | "after";
  } | null>(null);
  const [dragOverEnd, setDragOverEnd] = useState(false);

  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogCategory, setCatalogCategory] = useState<CategoryFilter>("todas");
  const [pdfModalOpen, setPdfModalOpen] = useState(false);

  const [dashboard, setDashboard] = useState<ClientDashboardDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const [farmFilter, setFarmFilter] = useState("");
  const [campaignFilter, setCampaignFilter] = useState("");

  // BCR grain prices are fetched on-demand when harvest-valuation is active
  const [grainPrices, setGrainPrices] = useState<GrainPricesResponse | null>(null);
  const [marketLoading, setMarketLoading] = useState(false);
  const [marketVersion, setMarketVersion] = useState(0);

  const activeIds = useMemo(() => layout.map((item) => item.id), [layout]);
  const needsMarketData = activeIds.includes("harvest-valuation");

  const updateLayout = useCallback(
    (updater: (prev: SavedMetricWidgetItem[]) => SavedMetricWidgetItem[]) => {
      setLayout((prev) => {
        const next = updater(prev);
        saveMetricLayout(userId, next);
        return next;
      });
    },
    [userId],
  );

  const toggleWidget = useCallback(
    (id: ClientMetricWidgetId) => {
      const def = CLIENT_METRIC_WIDGET_MAP.get(id);
      if (!def) return;
      updateLayout((prev) =>
        prev.some((item) => item.id === id)
          ? prev.filter((item) => item.id !== id)
          : [...prev, { id, span: def.size }],
      );
    },
    [updateLayout],
  );

  const moveWidget = useCallback(
    (index: number, delta: -1 | 1) => {
      updateLayout((prev) => {
        const target = index + delta;
        if (target < 0 || target >= prev.length) return prev;
        const copy = [...prev];
        const [moved] = copy.splice(index, 1);
        copy.splice(target, 0, moved);
        return copy;
      });
    },
    [updateLayout],
  );

  const toggleWidgetSpan = useCallback(
    (id: ClientMetricWidgetId) => {
      updateLayout((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, span: item.span === "full" ? "half" : "full" }
            : item,
        ),
      );
    },
    [updateLayout],
  );

  const resetDefaults = useCallback(() => {
    updateLayout(() => DEFAULT_CLIENT_METRIC_LAYOUT.map((item) => ({ ...item })));
  }, [updateLayout]);

  const clearDragState = useCallback(() => {
    setDraggedId(null);
    setDragOver(null);
    setDragOverEnd(false);
  }, []);

  const handleToggleEditMode = useCallback(() => {
    setEditMode((prev) => !prev);
    clearDragState();
  }, [clearDragState]);

  const handleDragStart = useCallback(
    (id: ClientMetricWidgetId, e: DragEvent<HTMLElement>) => {
      setDraggedId(id);
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", id);
    },
    [],
  );

  const handleDragOverWidget = useCallback(
    (targetId: ClientMetricWidgetId, e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (!draggedId || draggedId === targetId) {
        if (dragOver) setDragOver(null);
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      const relY = (e.clientY - rect.top) / Math.max(rect.height, 1);
      const relX = (e.clientX - rect.left) / Math.max(rect.width, 1);
      const position: "before" | "after" =
        relY < 0.35 ? "before" : relY > 0.65 ? "after" : relX < 0.5 ? "before" : "after";

      setDragOverEnd(false);
      setDragOver((prev) =>
        prev && prev.id === targetId && prev.position === position
          ? prev
          : { id: targetId, position },
      );
    },
    [draggedId, dragOver],
  );

  const handleDropOnWidget = useCallback(
    (targetId: ClientMetricWidgetId, e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      const sourceId =
        draggedId ?? (e.dataTransfer.getData("text/plain") as ClientMetricWidgetId);
      const position = dragOver?.id === targetId ? dragOver.position : "before";
      clearDragState();
      if (!sourceId || sourceId === targetId) return;

      updateLayout((prev) => {
        const draggedItem = prev.find((item) => item.id === sourceId);
        if (!draggedItem) return prev;
        const remaining = prev.filter((item) => item.id !== sourceId);
        const targetIdx = remaining.findIndex((item) => item.id === targetId);
        if (targetIdx === -1) return prev;
        const insertIdx = position === "after" ? targetIdx + 1 : targetIdx;
        remaining.splice(insertIdx, 0, draggedItem);
        return remaining;
      });
    },
    [draggedId, dragOver, clearDragState, updateLayout],
  );

  const handleDragOverEnd = useCallback((e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOver(null);
    setDragOverEnd(true);
  }, []);

  const handleDropAtEnd = useCallback(
    (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      const sourceId =
        draggedId ?? (e.dataTransfer.getData("text/plain") as ClientMetricWidgetId);
      clearDragState();
      if (!sourceId) return;

      updateLayout((prev) => {
        const draggedItem = prev.find((item) => item.id === sourceId);
        if (!draggedItem) return prev;
        return [...prev.filter((item) => item.id !== sourceId), draggedItem];
      });
    },
    [draggedId, clearDragState, updateLayout],
  );

  const handleFarmChange = useCallback((nextFarmId: string) => {
    setLoading(true);
    setError(null);
    setFarmFilter(nextFarmId);
  }, []);

  const handleCampaignChange = useCallback((nextCampaign: string) => {
    setLoading(true);
    setError(null);
    setCampaignFilter(nextCampaign);
  }, []);

  const handleRefresh = useCallback(() => {
    setLoading(true);
    setError(null);
    setVersion((v) => v + 1);
    setMarketVersion((v) => v + 1);
  }, []);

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
      } catch {
        if (!alive) return;
        setError(
          "No se pudieron cargar las métricas de tu campo. Revisá tu conexión e intentá nuevamente.",
        );
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [farmFilter, campaignFilter, version]);

  useEffect(() => {
    if (!needsMarketData) return;
    let alive = true;
    (async () => {
      setMarketLoading(true);
      try {
        const prices = await getGrainPrices();
        if (alive) setGrainPrices(prices);
      } catch {
        /* fallback handled in widget empty state */
      } finally {
        if (alive) setMarketLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [needsMarketData, marketVersion]);

  const activeItems = useMemo(
    () =>
      layout
        .map((item) => {
          const widget = CLIENT_METRIC_WIDGET_MAP.get(item.id);
          return widget ? { widget, span: item.span } : null;
        })
        .filter(
          (
            entry,
          ): entry is { widget: MetricWidgetDefinition; span: SavedMetricWidgetItem["span"] } =>
            entry !== null,
        ),
    [layout],
  );

  const filteredCatalog = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    return CLIENT_METRIC_WIDGETS.filter((widget) => {
      if (catalogCategory !== "todas" && widget.category !== catalogCategory) {
        return false;
      }
      if (!q) return true;
      return (
        widget.title.toLowerCase().includes(q) ||
        widget.description.toLowerCase().includes(q) ||
        METRIC_CATEGORY_LABELS[widget.category].toLowerCase().includes(q)
      );
    });
  }, [catalogQuery, catalogCategory]);

  const catalogPage = usePagination(filteredCatalog);

  const hasMultipleOwnFarms = Boolean(dashboard && dashboard.farms.length > 1);
  const singleFarm =
    dashboard && dashboard.farms.length === 1 ? dashboard.farms[0] : null;

  const renderContext: MetricWidgetRenderContext | null = dashboard
    ? {
        dashboard,
        loading,
        hasMultipleOwnFarms,
        grainPrices,
        marketLoading,
      }
    : null;

  return (
    <>
      {/* Command header */}
      <section className="op-plate mb-5 flex flex-wrap items-end justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <p className="op-label">
            Analítica configurable · {dashboard?.client.name ?? "Mi establecimiento"}
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink">
            Métricas de tu campo
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-soft">
            {singleFarm ? `${singleFarm.name} · ` : ""}
            Armá tu tablero con las estadísticas que necesitás y exportá informes en PDF por fecha o mes.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          {hasMultipleOwnFarms && dashboard ? (
            <label className="flex flex-col gap-1">
              <span className="op-label">Establecimiento</span>
              <select
                aria-label="Filtrar métricas por establecimiento"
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
                aria-label="Filtrar métricas por campaña"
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

          <button
            type="button"
            onClick={() => setPdfModalOpen(true)}
            disabled={!dashboard}
            className="op-btn"
          >
            <DownloadIcon className="h-4 w-4" />
            Descargar PDF
          </button>

          <button
            type="button"
            onClick={handleToggleEditMode}
            aria-pressed={editMode}
            className={`op-btn ${editMode ? "op-btn--primary" : ""}`}
          >
            <EditIcon className="h-4 w-4" />
            <span>{editMode ? "Terminar edición" : "Editar página"}</span>
          </button>
        </div>
      </section>

      {/* Page Editor Banner */}
      {editMode ? (
        <section
          aria-label="Modo edición del tablero"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-agro-green/40 bg-agro-green/5 px-4 py-3"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="green">Editor activo</Badge>
              <span className="text-sm font-semibold text-ink">
                Personalizá la ubicación y el tamaño de tus widgets
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-soft">
              Arrastrá cualquier tarjeta con el mouse para reordenarla, cambiá su ancho entre 1 o 2 columnas o agregá nuevas métricas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={resetDefaults}>
              Restablecer
            </Button>
            <Button variant="secondary" onClick={() => setCatalogOpen(true)}>
              <PlusIcon className="h-4 w-4" />
              Agregar widgets ({activeItems.length}/{CLIENT_METRIC_WIDGETS.length})
            </Button>
            <Button onClick={handleToggleEditMode}>Listo</Button>
          </div>
        </section>
      ) : null}

      {error && !dashboard ? (
        <Card className="p-6">
          <Alert tone="error" title="No se pudieron cargar las métricas">
            {error}
          </Alert>
          <div className="mt-4">
            <Button variant="secondary" onClick={handleRefresh}>
              <RefreshIcon className="h-4 w-4" />
              Reintentar
            </Button>
          </div>
        </Card>
      ) : (
        <>
          {error ? (
            <Alert
              tone="warning"
              title="Actualización incompleta"
              className="mb-5"
              onDismiss={() => setError(null)}
            >
              {error}
            </Alert>
          ) : null}

          {loading && !dashboard ? (
            <MetricsSkeleton />
          ) : activeItems.length === 0 ? (
            <Card className="p-6">
              <EmptyState
                icon={<ChartIcon />}
                title="Tu tablero de métricas está vacío"
                subtitle="Activá Editar página y agregá los widgets que quieras ver en tu panel."
              />
              <div className="mt-2 flex justify-center gap-2">
                {!editMode ? (
                  <Button
                    onClick={() => {
                      setEditMode(true);
                      setCatalogOpen(true);
                    }}
                  >
                    <EditIcon className="h-4 w-4" />
                    Editar página y agregar widgets
                  </Button>
                ) : (
                  <Button onClick={() => setCatalogOpen(true)}>
                    <PlusIcon className="h-4 w-4" />
                    Agregar widgets
                  </Button>
                )}
              </div>
            </Card>
          ) : renderContext ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {activeItems.map(({ widget, span }, index) => (
                <MetricWidgetFrame
                  key={widget.id}
                  widget={widget}
                  span={span}
                  editMode={editMode}
                  isDragging={draggedId === widget.id}
                  dropPosition={
                    dragOver?.id === widget.id ? dragOver.position : null
                  }
                  canMovePrev={index > 0}
                  canMoveNext={index < activeItems.length - 1}
                  onMovePrev={() => moveWidget(index, -1)}
                  onMoveNext={() => moveWidget(index, 1)}
                  onToggleSpan={() => toggleWidgetSpan(widget.id)}
                  onRemove={() => toggleWidget(widget.id)}
                  onDragStart={(e) => handleDragStart(widget.id, e)}
                  onDragOver={(e) => handleDragOverWidget(widget.id, e)}
                  onDrop={(e) => handleDropOnWidget(widget.id, e)}
                  onDragEnd={clearDragState}
                >
                  {widget.render(renderContext)}
                </MetricWidgetFrame>
              ))}

              {editMode && draggedId ? (
                <div
                  onDragOver={handleDragOverEnd}
                  onDrop={handleDropAtEnd}
                  className={`flex min-h-24 items-center justify-center rounded-card-lg border-2 border-dashed p-4 text-xs font-semibold transition-colors lg:col-span-2 ${
                    dragOverEnd
                      ? "border-agro-green bg-agro-green/10 text-agro-green-text"
                      : "border-agro-border-strong bg-base-subtle/30 text-ink-soft"
                  }`}
                >
                  Soltá acá para mover al final del tablero
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}

      {/* Widget Catalog Drawer */}
      <Drawer
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        title="Catálogo de widgets"
        subtitle="Activá o quitá estadísticas de tu tablero. Después podés arrastrarlas para ubicarlas."
        widthClass="max-w-xl"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" onClick={resetDefaults}>
              Restablecer predeterminados
            </Button>
            <Button onClick={() => setCatalogOpen(false)}>Listo</Button>
          </div>
        }
      >
        <div className="space-y-4 p-5">
          <label className="relative block">
            <span className="sr-only">Buscar métrica</span>
            <span
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
              aria-hidden="true"
            >
              <SearchIcon className="h-4 w-4" />
            </span>
            <input
              type="search"
              value={catalogQuery}
              onChange={(e) => setCatalogQuery(e.target.value)}
              placeholder="Buscar métrica o estadística…"
              className="op-input w-full pl-9"
            />
          </label>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORY_TABS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCatalogCategory(cat.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  catalogCategory === cat.id
                    ? "bg-agro-green/15 text-agro-green-text"
                    : "bg-base-subtle/50 text-ink-soft hover:bg-base-subtle hover:text-ink"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {filteredCatalog.length === 0 ? (
            <EmptyState
              icon={<SearchIcon />}
              title="Sin widgets que coincidan"
              subtitle="Probá cambiando la búsqueda o la categoría seleccionada."
            />
          ) : (
            <ul className="divide-y divide-agro-border rounded-xl border border-agro-border">
              {catalogPage.rows.map((widget) => {
                const isActive = activeIds.includes(widget.id);
                return (
                  <li
                    key={widget.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <Badge tone={isActive ? "green" : "slate"}>
                        {METRIC_CATEGORY_LABELS[widget.category]}
                      </Badge>
                      <p className="mt-1.5 text-sm font-semibold text-ink">
                        {widget.title}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-soft">
                        {widget.description}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleWidget(widget.id)}
                      className={`op-btn shrink-0 ${isActive ? "" : "op-btn--primary"}`}
                    >
                      {isActive ? (
                        <>
                          <XIcon className="h-3.5 w-3.5" />
                          Quitar
                        </>
                      ) : (
                        <>
                          <PlusIcon className="h-3.5 w-3.5" />
                          Agregar
                        </>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <Pager {...catalogPage} loading={false} />
        </div>
      </Drawer>

      {/* PDF Report Export Modal */}
      <ClientMetricsPdfModal
        open={pdfModalOpen}
        onClose={() => setPdfModalOpen(false)}
        dashboard={dashboard}
        initialFarmId={farmFilter}
        initialCampaign={campaignFilter}
        activeWidgetIds={activeIds}
      />
    </>
  );
}

export default function MetricasPage() {
  const { user, ready } = useAuth();

  return (
    <DashboardLayout
      title="Métricas"
      sidebarItems={navItems}
      breadcrumb="Estadísticas configurables"
    >
      {!ready || !user ? (
        <MetricsSkeleton />
      ) : (
        <ClientMetricsBoard key={user.id} userId={user.id} />
      )}
    </DashboardLayout>
  );
}
