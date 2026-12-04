"use client";

import { useState } from "react";
import { Badge, Button, Modal } from "@/components/ui/primitives";
import { Alert } from "@/components/ui/feedback";
import { CalendarIcon, CheckIcon, DownloadIcon } from "@/components/ui/icons";
import {
  CLIENT_METRIC_WIDGETS,
  DEFAULT_CLIENT_METRIC_WIDGET_IDS,
  METRIC_CATEGORY_LABELS,
  type ClientMetricWidgetId,
} from "@/components/metrics/client-metrics-registry";
import { generateClientMetricsPdf } from "@/lib/client-metrics-pdf";
import {
  getClientDashboard,
  getClientReportSummary,
  getGrainPrices,
  type ClientDashboardDTO,
} from "@/api/client";

type PeriodMode = "month" | "range" | "all";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function getDefaultMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
}

function getMonthBounds(monthValue: string): { from: string; to: string; label: string } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(monthValue);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;

  const lastDay = new Date(year, month, 0).getDate();
  const from = `${year}-${pad2(month)}-01`;
  const to = `${year}-${pad2(month)}-${pad2(lastDay)}`;

  const monthName = new Intl.DateTimeFormat("es-AR", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, month - 1, 1));
  const capitalized = monthName.charAt(0).toUpperCase() + monthName.slice(1);

  return {
    from,
    to,
    label: `${capitalized} (01/${pad2(month)}/${year} al ${pad2(lastDay)}/${pad2(month)}/${year})`,
  };
}

function formatIsoToAr(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function getDefaultRange(): { from: string; to: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = pad2(now.getMonth() + 1);
  const day = pad2(now.getDate());
  return {
    from: `${year}-${month}-01`,
    to: `${year}-${month}-${day}`,
  };
}

function slugifyFilePart(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function PdfModalContent({
  onClose,
  dashboard,
  initialFarmId,
  initialCampaign,
  activeWidgetIds,
}: {
  onClose: () => void;
  dashboard: ClientDashboardDTO;
  initialFarmId: string;
  initialCampaign: string;
  activeWidgetIds: ClientMetricWidgetId[];
}) {
  const initialRange = getDefaultRange();
  const [periodMode, setPeriodMode] = useState<PeriodMode>("month");
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getDefaultMonth());
  const [fromDate, setFromDate] = useState<string>(initialRange.from);
  const [toDate, setToDate] = useState<string>(initialRange.to);
  const [farmId, setFarmId] = useState<string>(initialFarmId);
  const [campaign, setCampaign] = useState<string>(initialCampaign);
  const [selectedIds, setSelectedIds] = useState<ClientMetricWidgetId[]>(() =>
    activeWidgetIds.length > 0
      ? [...activeWidgetIds]
      : [...DEFAULT_CLIENT_METRIC_WIDGET_IDS],
  );
  const [includeAiSummary, setIncludeAiSummary] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const selectedSet = new Set(selectedIds);
  const hasMultipleFarms = dashboard.farms.length > 1;

  const toggleMetric = (id: ClientMetricWidgetId) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const selectAllMetrics = () => {
    setSelectedIds(CLIENT_METRIC_WIDGETS.map((w) => w.id));
  };

  const selectBoardMetrics = () => {
    setSelectedIds(
      activeWidgetIds.length > 0
        ? [...activeWidgetIds]
        : [...DEFAULT_CLIENT_METRIC_WIDGET_IDS],
    );
  };

  const clearMetrics = () => {
    setSelectedIds([]);
  };

  const handleDownload = async () => {
    setExportError(null);

    if (selectedIds.length === 0) {
      setExportError("Seleccioná al menos una métrica para incluir en el informe.");
      return;
    }

    let from: string | undefined;
    let to: string | undefined;
    let periodLabel = "Histórico completo";
    let periodSlug = "historico";

    if (periodMode === "month") {
      const bounds = getMonthBounds(selectedMonth);
      if (!bounds) {
        setExportError("Elegí un mes válido para generar el informe.");
        return;
      }
      from = bounds.from;
      to = bounds.to;
      periodLabel = bounds.label;
      periodSlug = selectedMonth;
    } else if (periodMode === "range") {
      if (!fromDate || !toDate) {
        setExportError("Completá la fecha de inicio y la fecha de fin.");
        return;
      }
      if (fromDate > toDate) {
        setExportError("La fecha Desde no puede ser posterior a la fecha Hasta.");
        return;
      }
      from = fromDate;
      to = toDate;
      periodLabel = `Del ${formatIsoToAr(fromDate)} al ${formatIsoToAr(toDate)}`;
      periodSlug = `${fromDate}_a_${toDate}`;
    }

    setExporting(true);
    try {
      const needsGrainPrices = selectedIds.includes("harvest-valuation");
      const [filteredDashboard, grainPrices, executiveSummary] = await Promise.all([
        getClientDashboard({
          farmId: farmId || undefined,
          campaign: campaign || undefined,
          from,
          to,
        }),
        needsGrainPrices ? getGrainPrices().catch(() => null) : Promise.resolve(null),
        includeAiSummary
          ? getClientReportSummary({
              farmId: farmId || undefined,
              campaign: campaign || undefined,
              from,
              to,
              periodLabel,
              metrics: selectedIds,
            }).catch(() => null)
          : Promise.resolve(null),
      ]);

      const farmLabel = farmId
        ? (filteredDashboard.farms.find((f) => f.id === farmId)?.name ?? "Establecimiento")
        : filteredDashboard.farms.length === 1
          ? filteredDashboard.farms[0].name
          : "Todos los establecimientos";
      const campaignLabel = campaign ? `Campaña ${campaign}` : "Todas las campañas";
      const scopeLabel = `${farmLabel} · ${campaignLabel}`;

      const clientSlug = slugifyFilePart(filteredDashboard.client.name) || "campo";
      const fileName = `informe-metricas-${clientSlug}-${periodSlug}.pdf`;

      await generateClientMetricsPdf({
        dashboard: filteredDashboard,
        selectedWidgetIds: selectedIds,
        periodLabel,
        scopeLabel,
        hasDateFilter: Boolean(from || to),
        grainPrices,
        executiveSummary,
        fileName,
      });

      onClose();
    } catch {
      setExportError(
        "No se pudo generar el informe PDF con los datos seleccionados. Intentá nuevamente.",
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <Modal
      open
      onClose={exporting ? () => {} : onClose}
      title="Descargar informe en PDF"
      subtitle="Elegí el período y las métricas que querés incluir en el reporte."
      widthClass="max-w-2xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-ink-soft">
            <strong className="op-num text-ink">{selectedIds.length}</strong> de{" "}
            {CLIENT_METRIC_WIDGETS.length} métricas seleccionadas
          </span>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={onClose} disabled={exporting}>
              Cancelar
            </Button>
            <Button
              onClick={handleDownload}
              disabled={exporting || selectedIds.length === 0}
            >
              <DownloadIcon className="h-4 w-4" />
              {exporting ? "Generando PDF…" : "Descargar PDF"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {exportError ? (
          <Alert
            tone="error"
            title="Revisá los datos del informe"
            onDismiss={() => setExportError(null)}
          >
            {exportError}
          </Alert>
        ) : null}

        {/* Period selection */}
        <section className="space-y-3 rounded-xl border border-agro-border bg-base-subtle/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
              <CalendarIcon className="h-4 w-4 text-agro-green-text" />
              Período del informe
            </span>

            <div className="flex items-center gap-1 rounded-lg border border-agro-border bg-card p-0.5">
              {(
                [
                  { id: "month", label: "Por mes" },
                  { id: "range", label: "Entre fechas" },
                  { id: "all", label: "Todo el período" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPeriodMode(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    periodMode === tab.id
                      ? "bg-agro-green text-white"
                      : "text-ink-soft hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {periodMode === "month" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="op-label">Mes y año</span>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="op-input"
                />
              </label>
              <div className="flex items-end pb-2 text-xs text-ink-soft">
                Se filtrarán labores aprobadas, cosechas y recepciones dentro del mes elegido.
              </div>
            </div>
          ) : periodMode === "range" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="op-label">Desde</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="op-input"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="op-label">Hasta</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="op-input"
                />
              </label>
            </div>
          ) : (
            <p className="text-xs text-ink-soft">
              Incluye todos los registros aprobados disponibles para el establecimiento y campaña seleccionados.
            </p>
          )}

          {(hasMultipleFarms || dashboard.campaigns.length > 0) && (
            <div className="grid grid-cols-1 gap-3 border-t border-agro-border pt-3 sm:grid-cols-2">
              {hasMultipleFarms ? (
                <label className="flex flex-col gap-1">
                  <span className="op-label">Establecimiento</span>
                  <select
                    value={farmId}
                    onChange={(e) => setFarmId(e.target.value)}
                    className="op-input"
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

              {dashboard.campaigns.length > 0 ? (
                <label className="flex flex-col gap-1">
                  <span className="op-label">Campaña</span>
                  <select
                    value={campaign}
                    onChange={(e) => setCampaign(e.target.value)}
                    className="op-input"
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
            </div>
          )}
        </section>

        {/* AI executive summary toggle */}
        <section>
          <button
            type="button"
            onClick={() => setIncludeAiSummary((prev) => !prev)}
            aria-pressed={includeAiSummary}
            className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
              includeAiSummary
                ? "border-agro-green bg-agro-green/5"
                : "border-agro-border bg-card hover:bg-base-subtle/40"
            }`}
          >
            <span
              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                includeAiSummary
                  ? "border-agro-green bg-agro-green text-white"
                  : "border-agro-border-strong bg-card"
              }`}
            >
              {includeAiSummary ? (
                <CheckIcon className="h-3 w-3" strokeWidth={2.5} />
              ) : null}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">
                Incluir resumen ejecutivo con IA
              </p>
              <p className="mt-0.5 text-xs text-ink-soft">
                Agrega al inicio del PDF un análisis breve de la campaña y los puntos clave a tener en cuenta.
              </p>
            </div>
          </button>
        </section>

        {/* Metrics checklist */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-ink">
              Métricas a incluir
            </span>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={selectBoardMetrics}
                className="font-semibold text-agro-green-text hover:underline"
              >
                Activas en tablero
              </button>
              <span className="text-ink-faint">·</span>
              <button
                type="button"
                onClick={selectAllMetrics}
                className="font-semibold text-agro-green-text hover:underline"
              >
                Todas
              </button>
              <span className="text-ink-faint">·</span>
              <button
                type="button"
                onClick={clearMetrics}
                className="font-medium text-ink-soft hover:text-ink hover:underline"
              >
                Ninguna
              </button>
            </div>
          </div>

          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {CLIENT_METRIC_WIDGETS.map((widget) => {
              const checked = selectedSet.has(widget.id);
              return (
                <li key={widget.id}>
                  <button
                    type="button"
                    onClick={() => toggleMetric(widget.id)}
                    aria-pressed={checked}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                      checked
                        ? "border-agro-green bg-agro-green/5"
                        : "border-agro-border bg-card hover:bg-base-subtle/40"
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? "border-agro-green bg-agro-green text-white"
                          : "border-agro-border-strong bg-card"
                      }`}
                    >
                      {checked ? <CheckIcon className="h-3 w-3" strokeWidth={2.5} /> : null}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-ink">{widget.title}</p>
                      <div className="mt-1">
                        <Badge tone={checked ? "green" : "slate"}>
                          {METRIC_CATEGORY_LABELS[widget.category]}
                        </Badge>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </Modal>
  );
}

export function ClientMetricsPdfModal({
  open,
  onClose,
  dashboard,
  initialFarmId,
  initialCampaign,
  activeWidgetIds,
}: {
  open: boolean;
  onClose: () => void;
  dashboard: ClientDashboardDTO | null;
  initialFarmId: string;
  initialCampaign: string;
  activeWidgetIds: ClientMetricWidgetId[];
}) {
  if (!open || !dashboard) {
    return null;
  }

  return (
    <PdfModalContent
      onClose={onClose}
      dashboard={dashboard}
      initialFarmId={initialFarmId}
      initialCampaign={initialCampaign}
      activeWidgetIds={activeWidgetIds}
    />
  );
}
