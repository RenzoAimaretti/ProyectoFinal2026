import { CHART_COLORS } from "@/components/ui/charts";
import type { StatusMap, Tone } from "@/components/ui/primitives";
import {
  RECEPTION_STATUS_LABELS,
  STOCK_STATUS_LABELS,
  type LaborKind,
  type ReceptionStatus,
  type StockStatus,
} from "@/api/client";

const dateFmt = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const timeFmt = new Intl.DateTimeFormat("es-AR", {
  hour: "2-digit",
  minute: "2-digit",
});

export const num1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
export const num0 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

export const CROP_DONUT_PALETTE = [
  ...CHART_COLORS,
  "var(--color-agro-olive)",
  "var(--color-agro-mustard)",
];

export const LABOR_BADGE_TONE: Record<LaborKind, Tone> = {
  SIEMBRA: "green",
  PULVERIZACION: "wheat",
  FERTILIZACION: "slate",
  COSECHA: "earth",
  OTRO: "slate",
};

export const LABOR_PROGRESS_TONE: Record<
  "SIEMBRA" | "PULVERIZACION" | "FERTILIZACION" | "COSECHA",
  Tone
> = {
  SIEMBRA: "green",
  PULVERIZACION: "wheat",
  FERTILIZACION: "slate",
  COSECHA: "earth",
};

export const STOCK_BADGE_MAP: StatusMap<StockStatus> = {
  FALTANTE: { label: STOCK_STATUS_LABELS.FALTANTE, tone: "earth" },
  OK: { label: STOCK_STATUS_LABELS.OK, tone: "green" },
  SOBRANTE: { label: STOCK_STATUS_LABELS.SOBRANTE, tone: "wheat" },
};

export const RECEPTION_BADGE_MAP: StatusMap<ReceptionStatus> = {
  PENDIENTE_VALIDACION: {
    label: RECEPTION_STATUS_LABELS.PENDIENTE_VALIDACION,
    tone: "wheat",
  },
  VALIDADA: { label: RECEPTION_STATUS_LABELS.VALIDADA, tone: "green" },
  RECHAZADA: { label: RECEPTION_STATUS_LABELS.RECHAZADA, tone: "earth" },
};

export function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value.slice(0, 10) : dateFmt.format(d);
}

export function fmtTime(value: string | null | undefined): string {
  if (!value) return "Sin horario";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "Sin horario" : timeFmt.format(d);
}

export function fmtHarvestAmount(kg: number): { value: string; unit: string } {
  if (kg >= 1000) {
    return { value: num1.format(kg / 1000), unit: "tn" };
  }
  return { value: num0.format(kg), unit: "kg" };
}

export function fmtQuintalesPerHa(kgPerHa: number | null | undefined): string | null {
  if (typeof kgPerHa !== "number" || !Number.isFinite(kgPerHa) || kgPerHa <= 0) {
    return null;
  }
  return `${num1.format(kgPerHa / 100)} qq/ha`;
}

export function isRenderablePhotoUrl(url: string): boolean {
  return /^(?:\/uploads\/|https?:\/\/|data:|blob:)/i.test(url);
}
