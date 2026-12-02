import { useCallback, useEffect, useState } from "react";
import { API_BASE, ApiError, getToken, handleUnauthorized } from "@/api/client";
import { Alert } from "@/components/ui/feedback";
import { FinanceIcon } from "@/components/ui/icons";
import { Button, EmptyState } from "@/components/ui/primitives";
import { DataTable, type DataTableColumn } from "@/components/ui/table";

export type InvoiceStatus = "EMITIDA" | "COBRADA" | "ANULADA";
export type Invoice = { id: string; number: string; clientId: string; issueDate: string; totalAmount: number; status: InvoiceStatus };
export type PaymentKind = "FACTURADO" | "INFORMAL";
export type Payment = { id: string; clientId: string; kind: PaymentKind; method: "EFECTIVO" | "TRANSFERENCIA" | "CHEQUE" | "ECHEQ"; amount: number; date: string; usdRate: number | null; invoiceId: string | null; notes: string | null };
export type ChequeStatus = "EN_CARTERA" | "DEPOSITADO" | "COBRADO" | "RECHAZADO" | "ENDOSADO";
export type Cheque = { id: string; number: string; issuer: string; dueDate: string; amount: number; status: ChequeStatus; paymentId?: string | null; invoiceId?: string | null; bank?: string | null; notes?: string | null; receivedAt?: string; frontPhotoKey?: string | null; backPhotoKey?: string | null };
export type EcheqStatus = "PENDIENTE" | "ACREDITADO" | "DEBITADO" | "RECHAZADO";
export type Echeq = { id: string; code: string; issuer: string; direction: "EMITIDO" | "RECIBIDO"; dueDate: string; amount: number; status: EcheqStatus; settlementDate: string | null; overdue?: boolean; paymentId?: string | null; outgoingPaymentId?: string | null; invoiceId?: string | null; notes?: string | null; receiptPhotoKey?: string | null };

type LoadState<T> = { data: T | null; loading: boolean; error: string | null };

export const amountFormatter = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" });
const dateFormatter = new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
export function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date);
}

export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    const body = error.body;
    if (body && typeof body === "object" && "message" in body) {
      const message = (body as { message: unknown }).message;
      if (typeof message === "string") return message;
      if (Array.isArray(message)) return message.filter((part): part is string => typeof part === "string").join(" ");
    }
    if (error.status === 401) return "Tu sesión expiró. Volvé a iniciar sesión.";
    if (error.status === 403) return "No tenés permisos para consultar las finanzas.";
    return `No se pudo completar la operación (código ${error.status}).`;
  }
  return "No pudimos conectar con el servidor. Revisá tu conexión e intentá nuevamente.";
}

// The shared API client has no PATCH helper.
export async function patchFinance<T>(path: string, body: object): Promise<T> {
  const token = getToken();
  const response = await fetch(`${API_BASE}${path}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body), cache: "no-store",
  });
  if (response.status === 401) handleUnauthorized();
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    throw new ApiError(response.status, `PATCH ${path} -> ${response.status}`, payload);
  }
  return response.json() as Promise<T>;
}

export function useBillingLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<LoadState<T>>({ data: null, loading: true, error: null });
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => {
    setState({ data: null, loading: true, error: null });
    setVersion((current) => current + 1);
  }, []);
  useEffect(() => {
    let alive = true;
    load().then((data) => { if (alive) setState({ data, loading: false, error: null }); })
      .catch((error: unknown) => { if (alive) setState({ data: null, loading: false, error: describeError(error) }); });
    return () => { alive = false; };
  }, [load, version]);
  return { state, refresh };
}

export function SectionContent<T extends { id: string }>({ state, onRetry, columns, rows, onRowClick, emptyTitle, emptySubtitle }: {
  state: LoadState<unknown>; onRetry: () => void; columns: DataTableColumn<T>[]; rows: T[]; onRowClick?: (row: T) => void;
  emptyTitle: string; emptySubtitle: string;
}) {
  if (state.error) return <div className="p-5"><Alert tone="error" title="No se pudieron cargar los datos">{state.error}</Alert><Button variant="secondary" className="mt-3" onClick={onRetry}>Reintentar</Button></div>;
  return <DataTable columns={columns} data={rows} rowKey={(row) => row.id} onRowClick={onRowClick} loading={state.loading} emptyState={<EmptyState icon={<FinanceIcon />} title={emptyTitle} subtitle={emptySubtitle} />} className="m-5" />;
}
