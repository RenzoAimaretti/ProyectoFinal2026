import type {
  ClientDashboardDTO,
  ClientReportSummaryDTO,
  GrainPricesResponse,
  LaborKind,
} from "@/api/client";
import { DOSAGE_BASIS_LABELS } from "@/api/client";
import {
  LOT_STATE_LABELS,
  LOT_STATES,
} from "@/lib/lot-map";
import {
  RECEPTION_BADGE_MAP,
  STOCK_BADGE_MAP,
  fmtDate,
  fmtHarvestAmount,
  fmtQuintalesPerHa,
  num0,
  num1,
} from "@/components/dashboard/client-dashboard-format";
import {
  CLIENT_METRIC_WIDGET_MAP,
  type ClientMetricWidgetId,
} from "@/components/metrics/client-metrics-registry";

type RGB = readonly [number, number, number];

const COLOR_BRAND_DARK: RGB = [28, 72, 49];
const COLOR_BRAND_GREEN: RGB = [55, 118, 78];
const COLOR_EARTH: RGB = [166, 95, 53];
const COLOR_INK: RGB = [31, 36, 33];
const COLOR_INK_SOFT: RGB = [96, 104, 99];
const COLOR_BORDER: RGB = [224, 220, 211];
const COLOR_SURFACE: RGB = [247, 245, 240];
const COLOR_WHITE: RGB = [255, 255, 255];

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 14;
const CONTENT_W = PAGE_W - MARGIN * 2;
const MAX_Y = 270;
const TABLE_HEADER_H = 7.5;

const LABOR_KIND_LABELS: Record<LaborKind, string> = {
  SIEMBRA: "Siembra",
  PULVERIZACION: "Pulverización",
  FERTILIZACION: "Fertilización",
  COSECHA: "Cosecha",
  OTRO: "Otras labores",
};

const arsFmt = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

function sanitizePdfText(value: string): string {
  return value
    .replace(/\u2026/g, "...")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"');
}

function normalizeGrainKey(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

type TableColumn = {
  header: string;
  width: number;
  align?: "left" | "right";
};

class MetricsPdfBuilder {
  private readonly doc: InstanceType<(typeof import("jspdf"))["jsPDF"]>;
  private y = MARGIN;

  constructor(JsPdfCtor: (typeof import("jspdf"))["jsPDF"]) {
    this.doc = new JsPdfCtor({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
      compress: true,
    });
  }

  ensureSpace(heightMm: number): void {
    if (this.y + heightMm > MAX_Y) {
      this.doc.addPage();
      this.y = MARGIN;
    }
  }

  drawDocumentHeader(params: {
    clientName: string;
    scopeLabel: string;
    periodLabel: string;
    generatedAtLabel: string;
  }): void {
    const { doc } = this;

    doc.setFillColor(...COLOR_BRAND_DARK);
    doc.roundedRect(MARGIN, this.y, CONTENT_W, 30, 2.5, 2.5, "F");

    doc.setTextColor(208, 228, 215);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text("AGROLIFY - INFORME DE MÉTRICAS", MARGIN + 5, this.y + 7);

    doc.setTextColor(...COLOR_WHITE);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text(sanitizePdfText(params.clientName), MARGIN + 5, this.y + 14.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(232, 240, 235);
    doc.text(
      sanitizePdfText(`Alcance: ${params.scopeLabel}`),
      MARGIN + 5,
      this.y + 21,
    );
    doc.text(
      sanitizePdfText(`Período: ${params.periodLabel}`),
      MARGIN + 5,
      this.y + 26.5,
    );

    doc.setFontSize(8);
    doc.text(
      sanitizePdfText(`Generado: ${params.generatedAtLabel}`),
      MARGIN + CONTENT_W - 5,
      this.y + 7,
      { align: "right" },
    );

    this.y += 36;
  }

  drawKpiStrip(
    cards: ReadonlyArray<{ label: string; value: string; hint?: string }>,
  ): void {
    this.ensureSpace(25);
    const gap = 3;
    const cardW = (CONTENT_W - gap * (cards.length - 1)) / cards.length;
    const cardH = 21;

    cards.forEach((card, index) => {
      const x = MARGIN + index * (cardW + gap);
      this.doc.setFillColor(...COLOR_SURFACE);
      this.doc.setDrawColor(...COLOR_BORDER);
      this.doc.roundedRect(x, this.y, cardW, cardH, 1.8, 1.8, "FD");

      this.doc.setFont("helvetica", "bold");
      this.doc.setFontSize(7);
      this.doc.setTextColor(...COLOR_INK_SOFT);
      this.doc.text(sanitizePdfText(card.label.toUpperCase()), x + 3, this.y + 5.5);

      this.doc.setFont("helvetica", "bold");
      this.doc.setFontSize(11);
      this.doc.setTextColor(...COLOR_INK);
      this.doc.text(sanitizePdfText(card.value), x + 3, this.y + 12.5);

      if (card.hint) {
        this.doc.setFont("helvetica", "normal");
        this.doc.setFontSize(7);
        this.doc.setTextColor(...COLOR_INK_SOFT);
        const clipped = this.doc.splitTextToSize(sanitizePdfText(card.hint), cardW - 6);
        this.doc.text(clipped[0] ?? "", x + 3, this.y + 17.8);
      }
    });

    this.y += 28;
  }

  drawSectionTitle(
    title: string,
    subtitle?: string,
    note?: string,
    minContentHeight = 26,
  ): void {
    let subtitleLines: string[] = [];
    if (subtitle) {
      this.doc.setFont("helvetica", "normal");
      this.doc.setFontSize(8.5);
      subtitleLines = this.doc.splitTextToSize(
        sanitizePdfText(subtitle),
        CONTENT_W,
      ) as string[];
    }

    let noteLines: string[] = [];
    if (note) {
      this.doc.setFont("helvetica", "italic");
      this.doc.setFontSize(8);
      noteLines = this.doc.splitTextToSize(
        sanitizePdfText(note),
        CONTENT_W,
      ) as string[];
    }

    const titleBlockHeight =
      9.8 +
      (subtitleLines.length > 0 ? subtitleLines.length * 4.3 + 1.2 : 0) +
      (noteLines.length > 0 ? noteLines.length * 4.0 + 1.2 : 0) +
      2.0;

    this.ensureSpace(titleBlockHeight + minContentHeight);

    this.doc.setFillColor(...COLOR_BRAND_GREEN);
    this.doc.rect(MARGIN, this.y + 0.4, 1.8, 5.2, "F");

    this.doc.setFont("helvetica", "bold");
    this.doc.setFontSize(11.5);
    this.doc.setTextColor(...COLOR_INK);
    this.doc.text(sanitizePdfText(title), MARGIN + 4.5, this.y + 4.2);
    this.y += 9.8;

    if (subtitleLines.length > 0) {
      this.doc.setFont("helvetica", "normal");
      this.doc.setFontSize(8.5);
      this.doc.setTextColor(...COLOR_INK_SOFT);
      for (const line of subtitleLines) {
        this.doc.text(line, MARGIN, this.y);
        this.y += 4.3;
      }
      this.y += 1.2;
    }

    if (noteLines.length > 0) {
      this.doc.setFont("helvetica", "italic");
      this.doc.setFontSize(8);
      this.doc.setTextColor(...COLOR_EARTH);
      for (const line of noteLines) {
        this.doc.text(line, MARGIN, this.y);
        this.y += 4.0;
      }
      this.y += 1.2;
    }

    this.y += 2.0;
  }

  drawEmptyBox(message: string): void {
    this.ensureSpace(15);
    this.doc.setFillColor(...COLOR_SURFACE);
    this.doc.setDrawColor(...COLOR_BORDER);
    this.doc.roundedRect(MARGIN, this.y, CONTENT_W, 11, 1.5, 1.5, "FD");

    this.doc.setFont("helvetica", "normal");
    this.doc.setFontSize(8.5);
    this.doc.setTextColor(...COLOR_INK_SOFT);
    this.doc.text(sanitizePdfText(message), MARGIN + 4, this.y + 6.8);
    this.y += 15;
  }

  drawSummaryRow(
    items: ReadonlyArray<{ label: string; value: string }>,
  ): void {
    this.ensureSpace(18);
    const gap = 3;
    const boxW = (CONTENT_W - gap * (items.length - 1)) / items.length;
    items.forEach((item, idx) => {
      const x = MARGIN + idx * (boxW + gap);
      this.doc.setFillColor(...COLOR_SURFACE);
      this.doc.setDrawColor(...COLOR_BORDER);
      this.doc.roundedRect(x, this.y, boxW, 14, 1.5, 1.5, "FD");

      this.doc.setFont("helvetica", "normal");
      this.doc.setFontSize(7.5);
      this.doc.setTextColor(...COLOR_INK_SOFT);
      this.doc.text(sanitizePdfText(item.label), x + 3, this.y + 4.8);

      this.doc.setFont("helvetica", "bold");
      this.doc.setFontSize(9.5);
      this.doc.setTextColor(...COLOR_INK);
      this.doc.text(sanitizePdfText(item.value), x + 3, this.y + 10.8);
    });
    this.y += 18;
  }

  drawProgressList(
    items: ReadonlyArray<{
      label: string;
      rightText: string;
      pct: number;
      color?: RGB;
    }>,
  ): void {
    for (const item of items) {
      this.ensureSpace(13);
      this.doc.setFont("helvetica", "bold");
      this.doc.setFontSize(8.5);
      this.doc.setTextColor(...COLOR_INK);
      this.doc.text(sanitizePdfText(item.label), MARGIN, this.y + 3.8);

      this.doc.setFont("helvetica", "normal");
      this.doc.setFontSize(8);
      this.doc.setTextColor(...COLOR_INK_SOFT);
      this.doc.text(sanitizePdfText(item.rightText), MARGIN + CONTENT_W, this.y + 3.8, {
        align: "right",
      });

      const barY = this.y + 6.0;
      this.doc.setFillColor(...COLOR_SURFACE);
      this.doc.setDrawColor(...COLOR_BORDER);
      this.doc.roundedRect(MARGIN, barY, CONTENT_W, 2.8, 1.2, 1.2, "FD");

      const pct = Math.max(0, Math.min(100, item.pct));
      if (pct > 0) {
        this.doc.setFillColor(...(item.color ?? COLOR_BRAND_GREEN));
        this.doc.roundedRect(
          MARGIN,
          barY,
          Math.max(2.8, (CONTENT_W * pct) / 100),
          2.8,
          1.2,
          1.2,
          "F",
        );
      }

      this.y += 12.5;
    }
    this.y += 3;
  }

  private measureTableRow(
    row: string[],
    columns: TableColumn[],
  ): { wrappedCells: string[][]; rowH: number } {
    this.doc.setFont("helvetica", "normal");
    this.doc.setFontSize(8);
    const wrappedCells = row.map((cell, colIdx) => {
      const colW = Math.max(8, columns[colIdx].width - 4);
      return this.doc.splitTextToSize(sanitizePdfText(cell), colW) as string[];
    });
    const maxLines = Math.max(1, ...wrappedCells.map((c) => c.length));
    const rowH = Math.max(7.2, maxLines * 4.0 + 3.2);
    return { wrappedCells, rowH };
  }

  drawTable(columns: TableColumn[], rows: string[][]): void {
    const drawHeader = () => {
      this.doc.setFillColor(...COLOR_BRAND_DARK);
      this.doc.rect(MARGIN, this.y, CONTENT_W, TABLE_HEADER_H, "F");
      this.doc.setFont("helvetica", "bold");
      this.doc.setFontSize(7.5);
      this.doc.setTextColor(...COLOR_WHITE);

      let x = MARGIN;
      for (const col of columns) {
        const textX = col.align === "right" ? x + col.width - 2 : x + 2;
        this.doc.text(sanitizePdfText(col.header), textX, this.y + 5.0, {
          align: col.align ?? "left",
        });
        x += col.width;
      }
      this.y += TABLE_HEADER_H;
    };

    const firstRowH =
      rows.length > 0 ? this.measureTableRow(rows[0], columns).rowH : TABLE_HEADER_H;
    this.ensureSpace(TABLE_HEADER_H + firstRowH + 2);
    drawHeader();

    rows.forEach((row, rowIdx) => {
      const { wrappedCells, rowH } = this.measureTableRow(row, columns);

      if (this.y + rowH > MAX_Y) {
        this.doc.addPage();
        this.y = MARGIN;
        drawHeader();
      }

      if (rowIdx % 2 === 1) {
        this.doc.setFillColor(...COLOR_SURFACE);
        this.doc.rect(MARGIN, this.y, CONTENT_W, rowH, "F");
      }

      this.doc.setDrawColor(...COLOR_BORDER);
      this.doc.line(MARGIN, this.y + rowH, MARGIN + CONTENT_W, this.y + rowH);

      this.doc.setFont("helvetica", "normal");
      this.doc.setFontSize(8);
      this.doc.setTextColor(...COLOR_INK);

      let x = MARGIN;
      columns.forEach((col, colIdx) => {
        const lines = wrappedCells[colIdx];
        const textX = col.align === "right" ? x + col.width - 2 : x + 2;
        lines.forEach((line, lineIdx) => {
          this.doc.text(line, textX, this.y + 4.8 + lineIdx * 4.0, {
            align: col.align ?? "left",
          });
        });
        x += col.width;
      });

      this.y += rowH;
    });

    this.y += 6;
  }

  addSpace(mm: number): void {
    this.y += mm;
  }

  drawExecutiveSummary(summary: ClientReportSummaryDTO): void {
    const innerLeft = MARGIN + 5.5;
    const innerWidth = CONTENT_W - 10;
    const bulletWidth = CONTENT_W - 15;

    this.doc.setFont("helvetica", "normal");
    this.doc.setFontSize(9);
    const paragraphLines = this.doc.splitTextToSize(
      sanitizePdfText(summary.summaryParagraph),
      innerWidth,
    ) as string[];

    this.doc.setFont("helvetica", "normal");
    this.doc.setFontSize(8.5);
    const highlightBullets = summary.keyHighlights.map(
      (item) =>
        this.doc.splitTextToSize(sanitizePdfText(item), bulletWidth) as string[],
    );
    const attentionBullets = summary.attentionItems.map(
      (item) =>
        this.doc.splitTextToSize(sanitizePdfText(item), bulletWidth) as string[],
    );

    let boxH = 5.5 + 6.5 + paragraphLines.length * 4.4 + 2.5;
    if (highlightBullets.length > 0) {
      boxH += 5.0;
      for (const lines of highlightBullets) {
        boxH += lines.length * 4.1 + 1.2;
      }
      boxH += 2.0;
    }
    if (attentionBullets.length > 0) {
      boxH += 5.0;
      for (const lines of attentionBullets) {
        boxH += lines.length * 4.1 + 1.2;
      }
      boxH += 1.5;
    }
    boxH += 4.5;

    this.ensureSpace(boxH + 4);

    const startY = this.y;
    this.doc.setFillColor(...COLOR_SURFACE);
    this.doc.setDrawColor(...COLOR_BORDER);
    this.doc.roundedRect(MARGIN, startY, CONTENT_W, boxH, 2.0, 2.0, "FD");

    this.doc.setFillColor(...COLOR_BRAND_GREEN);
    this.doc.rect(MARGIN, startY + 2, 1.8, boxH - 4, "F");

    let cursorY = startY + 6.0;
    this.doc.setFont("helvetica", "bold");
    this.doc.setFontSize(8.5);
    this.doc.setTextColor(...COLOR_BRAND_DARK);
    this.doc.text("RESUMEN EJECUTIVO DE LA CAMPAÑA", innerLeft, cursorY);

    this.doc.setFont("helvetica", "bold");
    this.doc.setFontSize(7.5);
    this.doc.setTextColor(...COLOR_INK_SOFT);
    this.doc.text(
      summary.source === "ai" ? "Análisis con IA" : "Resumen automático",
      MARGIN + CONTENT_W - 4,
      cursorY,
      { align: "right" },
    );

    cursorY += 6.2;
    this.doc.setFont("helvetica", "normal");
    this.doc.setFontSize(9);
    this.doc.setTextColor(...COLOR_INK);
    for (const line of paragraphLines) {
      this.doc.text(line, innerLeft, cursorY);
      cursorY += 4.4;
    }
    cursorY += 2.5;

    const drawBulletGroup = (
      heading: string,
      color: RGB,
      bullets: string[][],
    ) => {
      this.doc.setFont("helvetica", "bold");
      this.doc.setFontSize(8);
      this.doc.setTextColor(...color);
      this.doc.text(sanitizePdfText(heading), innerLeft, cursorY);
      cursorY += 5.0;

      this.doc.setFont("helvetica", "normal");
      this.doc.setFontSize(8.5);
      this.doc.setTextColor(...COLOR_INK);
      for (const lines of bullets) {
        this.doc.setFillColor(...color);
        this.doc.circle(innerLeft + 1.5, cursorY - 1.1, 0.8, "F");
        for (const line of lines) {
          this.doc.text(line, innerLeft + 4.5, cursorY);
          cursorY += 4.1;
        }
        cursorY += 1.2;
      }
    };

    if (highlightBullets.length > 0) {
      drawBulletGroup("Lo más destacado", COLOR_BRAND_GREEN, highlightBullets);
      cursorY += 2.0;
    }

    if (attentionBullets.length > 0) {
      drawBulletGroup("A tener en cuenta", COLOR_EARTH, attentionBullets);
    }

    this.y = startY + boxH + 7;
  }

  finalize(fileName: string): void {
    const totalPages = this.doc.getNumberOfPages();
    for (let page = 1; page <= totalPages; page += 1) {
      this.doc.setPage(page);
      this.doc.setDrawColor(...COLOR_BORDER);
      this.doc.line(MARGIN, PAGE_H - 14, PAGE_W - MARGIN, PAGE_H - 14);

      this.doc.setFont("helvetica", "normal");
      this.doc.setFontSize(7.5);
      this.doc.setTextColor(...COLOR_INK_SOFT);
      this.doc.text(
        "Agrolify - Informe generado a partir de datos reales del establecimiento",
        MARGIN,
        PAGE_H - 9.5,
      );
      this.doc.text(`Página ${page} de ${totalPages}`, PAGE_W - MARGIN, PAGE_H - 9.5, {
        align: "right",
      });
    }

    this.doc.save(fileName);
  }
}

export async function generateClientMetricsPdf(params: {
  dashboard: ClientDashboardDTO;
  selectedWidgetIds: ClientMetricWidgetId[];
  periodLabel: string;
  scopeLabel: string;
  hasDateFilter: boolean;
  grainPrices: GrainPricesResponse | null;
  executiveSummary?: ClientReportSummaryDTO | null;
  fileName: string;
}): Promise<void> {
  const {
    dashboard,
    selectedWidgetIds,
    periodLabel,
    scopeLabel,
    hasDateFilter,
    grainPrices,
    executiveSummary,
    fileName,
  } = params;

  const { jsPDF } = await import("jspdf");
  const pdf = new MetricsPdfBuilder(jsPDF);

  const generatedAtLabel = new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());

  pdf.drawDocumentHeader({
    clientName: dashboard.client.name,
    scopeLabel,
    periodLabel,
    generatedAtLabel,
  });

  const harvestFmt = fmtHarvestAmount(dashboard.summary.totalHarvestedKg);
  const avgYield = fmtQuintalesPerHa(dashboard.summary.avgYieldKgPerHa);
  pdf.drawKpiStrip([
    {
      label: "Superficie base",
      value: `${num0.format(dashboard.summary.totalSurfaceHa)} ha`,
      hint: `${dashboard.summary.totalLots} ${dashboard.summary.totalLots === 1 ? "lote" : "lotes"}`,
    },
    {
      label: "Sembrado",
      value: `${num1.format(dashboard.summary.sownHectares)} ha`,
      hint: `Aplicado: ${num1.format(dashboard.summary.appliedHectares)} ha`,
    },
    {
      label: "Cosecha del período",
      value:
        dashboard.summary.totalHarvestedKg > 0
          ? `${harvestFmt.value} ${harvestFmt.unit}`
          : "-",
      hint: avgYield ? `Rinde: ${avgYield}` : "Sin cosechas en el período",
    },
    {
      label: "Partes aprobados",
      value: String(dashboard.summary.approvedReportsCount),
      hint: `${dashboard.receptions.validatedCount} recepciones validadas`,
    },
  ]);

  if (executiveSummary) {
    pdf.drawExecutiveSummary(executiveSummary);
  }

  const hasMultipleOwnFarms = dashboard.farms.length > 1;
  const currentScopeNote = hasDateFilter
    ? "Nota: Esta métrica refleja el saldo o estado vigente actual del establecimiento."
    : undefined;

  for (const widgetId of selectedWidgetIds) {
    const def = CLIENT_METRIC_WIDGET_MAP.get(widgetId);
    if (!def) continue;

    switch (widgetId) {
      case "crop-breakdown": {
        const hasRows = dashboard.cropBreakdown.length > 0;
        pdf.drawSectionTitle(def.title, def.description, undefined, hasRows ? 26 : 16);
        if (!hasRows) {
          pdf.drawEmptyBox("No hay cultivos registrados para el filtro seleccionado.");
          break;
        }
        pdf.drawTable(
          [
            { header: "Cultivo", width: 52 },
            { header: "Lotes", width: 18, align: "right" },
            { header: "Sup. (ha)", width: 28, align: "right" },
            { header: "Sembrado", width: 28, align: "right" },
            { header: "Cosecha", width: 32, align: "right" },
            { header: "Rinde", width: 24, align: "right" },
          ],
          dashboard.cropBreakdown.map((row) => {
            const harv = fmtHarvestAmount(row.harvestedKg);
            return [
              row.crop,
              String(row.lotsCount),
              num1.format(row.totalAreaHa),
              num1.format(row.sownHectares),
              row.harvestedKg > 0 ? `${harv.value} ${harv.unit}` : "-",
              fmtQuintalesPerHa(row.avgYieldKgPerHa) ?? "-",
            ];
          }),
        );
        break;
      }

      case "labor-progress": {
        pdf.drawSectionTitle(def.title, def.description, undefined, 26);
        pdf.drawProgressList(
          dashboard.laborProgress.map((stage) => ({
            label: stage.label,
            rightText: `${num1.format(stage.coveredHectares)} ha cubiertas (${stage.coveragePct}%) - ${num1.format(stage.workedHectares)} ha pasadas - ${stage.reportsCount} ${stage.reportsCount === 1 ? "parte" : "partes"}`,
            pct: stage.coveragePct,
            color: stage.kind === "COSECHA" ? COLOR_EARTH : COLOR_BRAND_GREEN,
          })),
        );
        break;
      }

      case "weekly-rhythm": {
        const hasData = dashboard.weeklyActivity.some((w) => w.reportsCount > 0);
        pdf.drawSectionTitle(
          def.title,
          "Hectáreas trabajadas, toneladas cosechadas y partes aprobados por semana.",
          undefined,
          hasData ? 26 : 16,
        );
        if (!hasData) {
          pdf.drawEmptyBox("No hubo partes aprobados en la ventana semanal del período.");
          break;
        }
        pdf.drawTable(
          [
            { header: "Semana inicio", width: 42 },
            { header: "Etiqueta", width: 28 },
            { header: "Partes", width: 28, align: "right" },
            { header: "Sup. trabajada", width: 42, align: "right" },
            { header: "Cosecha (tn)", width: 42, align: "right" },
          ],
          dashboard.weeklyActivity.map((w) => [
            w.weekStart,
            w.label,
            String(w.reportsCount),
            `${num1.format(w.hectares)} ha`,
            w.harvestedKg > 0 ? `${num1.format(w.harvestedKg / 1000)} tn` : "-",
          ]),
        );
        break;
      }

      case "stock-balance": {
        const hasRows = dashboard.stockBalance.length > 0;
        pdf.drawSectionTitle(def.title, def.description, currentScopeNote, hasRows ? 26 : 16);
        if (!hasRows) {
          pdf.drawEmptyBox("Sin movimientos de insumos registrados.");
          break;
        }
        pdf.drawTable(
          [
            { header: "Insumo", width: 66 },
            { header: "Ingresado", width: 30, align: "right" },
            { header: "Consumido", width: 30, align: "right" },
            { header: "Disponible", width: 30, align: "right" },
            { header: "Estado", width: 26, align: "right" },
          ],
          dashboard.stockBalance.map((item) => [
            `${item.inputName} (${item.unit})`,
            num1.format(item.receivedQuantity),
            num1.format(item.consumedQuantity),
            num1.format(item.availableQuantity),
            STOCK_BADGE_MAP[item.status]?.label ?? item.status,
          ]),
        );
        break;
      }

      case "yield-by-lot": {
        const harvestedLots = [...dashboard.lots]
          .filter((l) => l.harvestedKg > 0)
          .sort(
            (a, b) =>
              (b.yieldKgPerHa ?? 0) - (a.yieldKgPerHa ?? 0) ||
              b.harvestedKg - a.harvestedKg,
          );
        pdf.drawSectionTitle(
          def.title,
          def.description,
          undefined,
          harvestedLots.length > 0 ? 26 : 16,
        );
        if (harvestedLots.length === 0) {
          pdf.drawEmptyBox("No hay lotes con cosechas aprobadas en este período.");
          break;
        }
        pdf.drawTable(
          [
            { header: "Lote", width: 64 },
            { header: "Cultivo", width: 34 },
            { header: "Sup. cos.", width: 26, align: "right" },
            { header: "Volumen", width: 32, align: "right" },
            { header: "Rinde", width: 26, align: "right" },
          ],
          harvestedLots.map((lot) => {
            const h = fmtHarvestAmount(lot.harvestedKg);
            return [
              hasMultipleOwnFarms ? `${lot.farmName} - ${lot.name}` : lot.name,
              lot.crop ?? "-",
              `${num1.format(lot.harvestedHectares)} ha`,
              `${h.value} ${h.unit}`,
              fmtQuintalesPerHa(lot.yieldKgPerHa) ?? "-",
            ];
          }),
        );
        break;
      }

      case "sown-vs-harvested": {
        const activeLots = dashboard.lots.filter(
          (l) => l.sownHectares > 0 || l.harvestedHectares > 0,
        );
        pdf.drawSectionTitle(
          def.title,
          def.description,
          undefined,
          activeLots.length > 0 ? 34 : 16,
        );
        if (activeLots.length === 0) {
          pdf.drawEmptyBox("No hay superficie sembrada ni cosechada en este período.");
          break;
        }
        const pendingHa = Math.max(
          0,
          dashboard.summary.sownHectares - dashboard.summary.harvestedHectares,
        );
        pdf.drawSummaryRow([
          { label: "Total sembrado", value: `${num1.format(dashboard.summary.sownHectares)} ha` },
          { label: "Total cosechado", value: `${num1.format(dashboard.summary.harvestedHectares)} ha` },
          { label: "Pendiente", value: `${num1.format(pendingHa)} ha` },
        ]);
        pdf.drawTable(
          [
            { header: "Lote", width: 64 },
            { header: "Cultivo", width: 36 },
            { header: "Sembrado", width: 28, align: "right" },
            { header: "Cosechado", width: 28, align: "right" },
            { header: "Avance", width: 26, align: "right" },
          ],
          activeLots.map((lot) => {
            const base = lot.sownHectares > 0 ? lot.sownHectares : lot.area;
            const pct =
              base > 0
                ? Math.min(100, Math.round((lot.harvestedHectares / base) * 100))
                : 0;
            return [
              hasMultipleOwnFarms ? `${lot.farmName} - ${lot.name}` : lot.name,
              lot.crop ?? "-",
              `${num1.format(lot.sownHectares)} ha`,
              `${num1.format(lot.harvestedHectares)} ha`,
              `${pct}%`,
            ];
          }),
        );
        break;
      }

      case "hours-efficiency": {
        const activities = dashboard.recentActivities;
        pdf.drawSectionTitle(
          def.title,
          def.description,
          undefined,
          activities.length > 0 ? 34 : 16,
        );
        if (activities.length === 0) {
          pdf.drawEmptyBox("No hay partes aprobados con horas registradas en este período.");
          break;
        }
        const totalHours = activities.reduce((acc, a) => acc + a.hours, 0);
        const totalHa = activities.reduce((acc, a) => acc + a.hectares, 0);
        const avgPace = totalHours > 0 ? totalHa / totalHours : null;
        pdf.drawSummaryRow([
          { label: "Horas totales", value: `${num1.format(totalHours)} hs` },
          { label: "Superficie pasada", value: `${num1.format(totalHa)} ha` },
          {
            label: "Ritmo medio",
            value: avgPace !== null ? `${num1.format(avgPace)} ha/h` : "-",
          },
        ]);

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

        pdf.drawTable(
          [
            { header: "Labor", width: 58 },
            { header: "Partes", width: 22, align: "right" },
            { header: "Horas", width: 32, align: "right" },
            { header: "Superficie", width: 38, align: "right" },
            { header: "Ritmo", width: 32, align: "right" },
          ],
          byKind.map((row) => {
            const pace = row.hours > 0 ? row.hectares / row.hours : null;
            return [
              LABOR_KIND_LABELS[row.kind],
              String(row.count),
              `${num1.format(row.hours)} hs`,
              `${num1.format(row.hectares)} ha`,
              pace !== null ? `${num1.format(pace)} ha/h` : "-",
            ];
          }),
        );
        break;
      }

      case "lot-states": {
        const hasLots = dashboard.lots.length > 0;
        pdf.drawSectionTitle(def.title, def.description, undefined, hasLots ? 26 : 16);
        if (!hasLots) {
          pdf.drawEmptyBox("No hay lotes disponibles en este alcance.");
          break;
        }
        const areaByState = new Map(LOT_STATES.map((s) => [s, 0]));
        for (const lot of dashboard.lots) {
          areaByState.set(lot.state, (areaByState.get(lot.state) ?? 0) + lot.area);
        }
        pdf.drawTable(
          [
            { header: "Estado del lote", width: 82 },
            { header: "Lotes", width: 45, align: "right" },
            { header: "Superficie (ha)", width: 55, align: "right" },
          ],
          LOT_STATES.map((state) => [
            LOT_STATE_LABELS[state],
            String(dashboard.lotStateCounts[state] ?? 0),
            `${num1.format(areaByState.get(state) ?? 0)} ha`,
          ]),
        );
        break;
      }

      case "active-recipes": {
        const lotsWithRecipe = dashboard.lots.filter((l) => Boolean(l.activeRecipe));
        pdf.drawSectionTitle(
          def.title,
          def.description,
          currentScopeNote,
          lotsWithRecipe.length > 0 ? 28 : 16,
        );
        if (lotsWithRecipe.length === 0) {
          pdf.drawEmptyBox("No hay recetas activas para los lotes seleccionados.");
          break;
        }
        pdf.drawTable(
          [
            { header: "Lote", width: 38 },
            { header: "Cultivo / Plaga", width: 44 },
            { header: "Caldo / Re-ap.", width: 36 },
            { header: "Productos recetados", width: 64 },
          ],
          lotsWithRecipe.map((lot) => {
            const recipe = lot.activeRecipe!;
            const itemsText =
              recipe.items.length > 0
                ? recipe.items
                    .map(
                      (i) =>
                        `${i.inputName}: ${num1.format(i.dose)} ${i.unit ?? ""} (${DOSAGE_BASIS_LABELS[i.dosageBasis]})`,
                    )
                    .join("; ")
                : "Sin productos";
            return [
              hasMultipleOwnFarms ? `${lot.farmName} - ${lot.name}` : lot.name,
              `${recipe.crop ?? lot.crop ?? "Sin cultivo"} / ${recipe.pest ?? "-"}`,
              `${num1.format(recipe.sprayVolume)} ${recipe.sprayVolumeUnit}${recipe.reapplicationDate ? ` | Re-ap: ${fmtDate(recipe.reapplicationDate)}` : ""}`,
              itemsText,
            ];
          }),
        );
        break;
      }

      case "input-shortages": {
        const rows = [...dashboard.stockBalance].sort(
          (a, b) => a.netVsPlanned - b.netVsPlanned,
        );
        pdf.drawSectionTitle(
          def.title,
          def.description,
          currentScopeNote,
          rows.length > 0 ? 26 : 16,
        );
        if (rows.length === 0) {
          pdf.drawEmptyBox("Sin movimientos ni recetas comprometidas.");
          break;
        }
        pdf.drawTable(
          [
            { header: "Insumo", width: 66 },
            { header: "Disponible", width: 30, align: "right" },
            { header: "Recetas", width: 30, align: "right" },
            { header: "Saldo neto", width: 30, align: "right" },
            { header: "Estado", width: 26, align: "right" },
          ],
          rows.map((row) => [
            `${row.inputName} (${row.unit})`,
            num1.format(row.availableQuantity),
            num1.format(row.plannedQuantity),
            `${row.netVsPlanned > 0 ? "+" : ""}${num1.format(row.netVsPlanned)}`,
            STOCK_BADGE_MAP[row.status]?.label ?? row.status,
          ]),
        );
        break;
      }

      case "receptions-summary": {
        const hasRecent = dashboard.receptions.recent.length > 0;
        pdf.drawSectionTitle(def.title, def.description, undefined, hasRecent ? 34 : 30);
        pdf.drawSummaryRow([
          { label: "Recepciones validadas", value: String(dashboard.receptions.validatedCount) },
          { label: "Pendientes de validar", value: String(dashboard.receptions.pendingCount) },
        ]);
        if (!hasRecent) {
          pdf.drawEmptyBox("No hay recepciones registradas en el período seleccionado.");
          break;
        }
        pdf.drawTable(
          [
            { header: "Fecha", width: 64 },
            { header: "Cantidad de productos", width: 62, align: "right" },
            { header: "Estado", width: 56, align: "right" },
          ],
          dashboard.receptions.recent.map((rec) => [
            fmtDate(rec.date),
            `${rec.itemsCount} ${rec.itemsCount === 1 ? "producto" : "productos"}`,
            RECEPTION_BADGE_MAP[rec.status]?.label ?? rec.status,
          ]),
        );
        break;
      }

      case "harvest-valuation": {
        const harvestedCrops = dashboard.cropBreakdown.filter((c) => c.harvestedKg > 0);
        const boardPrices = grainPrices?.prices ?? [];
        const hasValuationTable = harvestedCrops.length > 0 && Boolean(grainPrices) && boardPrices.length > 0;
        pdf.drawSectionTitle(
          def.title,
          def.description,
          undefined,
          hasValuationTable ? 34 : 16,
        );
        if (harvestedCrops.length === 0) {
          pdf.drawEmptyBox("No hay cosechas aprobadas en el período para valorizar.");
          break;
        }
        if (!grainPrices || boardPrices.length === 0) {
          pdf.drawEmptyBox(
            "La pizarra de cereales BCR no estuvo disponible al generar el informe.",
          );
          break;
        }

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

        pdf.drawSummaryRow([
          { label: "Total estimado (US$)", value: hasAnyValuation ? `US$ ${num0.format(totalUsd)}` : "S/C" },
          { label: "Total estimado ($ ARS)", value: hasAnyValuation ? arsFmt.format(totalArs) : "S/C" },
          { label: "Pizarra BCR", value: fmtDate(grainPrices.date) },
        ]);
        pdf.drawTable(
          [
            { header: "Cultivo", width: 66 },
            { header: "Cosecha", width: 34, align: "right" },
            { header: "US$ est.", width: 38, align: "right" },
            { header: "$ ARS est.", width: 44, align: "right" },
          ],
          matchedRows.map((row) => [
            row.boardLabel && row.boardLabel !== row.crop
              ? `${row.crop} (${row.boardLabel})`
              : row.crop,
            `${num1.format(row.tons)} tn`,
            row.estUsd !== null ? `US$ ${num0.format(row.estUsd)}` : "S/C",
            row.estArs !== null ? arsFmt.format(row.estArs) : "S/C",
          ]),
        );
        break;
      }
    }

    pdf.addSpace(2.5);
  }

  pdf.finalize(fileName);
}
