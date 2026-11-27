"use client";

import { useCallback, useState } from "react";
import { apiGet } from "@/api/client";
import { CreateChequeForm } from "@/components/finanzas/create-forms";
import { Alert } from "@/components/ui/feedback";
import { Button, Card, CardHeader, StatusBadge, type StatusMap } from "@/components/ui/primitives";
import { type DataTableColumn } from "@/components/ui/table";
import { amountFormatter, describeError, formatDate, patchFinance, SectionContent, useBillingLoad, type Cheque, type ChequeStatus } from "./billing-common";

const statuses: StatusMap<ChequeStatus> = {
  EN_CARTERA: { label: "En cartera", tone: "wheat" }, DEPOSITADO: { label: "Depositado", tone: "slate" },
  COBRADO: { label: "Cobrado", tone: "green" }, RECHAZADO: { label: "Rechazado", tone: "earth" }, ENDOSADO: { label: "Endosado", tone: "slate" },
};
const actions: Record<ChequeStatus, { status: ChequeStatus; label: string }[]> = {
  EN_CARTERA: [{ status: "DEPOSITADO", label: "Depositar" }, { status: "ENDOSADO", label: "Endosar" }, { status: "RECHAZADO", label: "Rechazar" }],
  DEPOSITADO: [{ status: "COBRADO", label: "Marcar cobrado" }, { status: "RECHAZADO", label: "Rechazar" }],
  COBRADO: [], RECHAZADO: [], ENDOSADO: [],
};

export function ChequesSection() {
  const [formOpen, setFormOpen] = useState(false);
  const [acting, setActing] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const load = useCallback(() => apiGet<Cheque[]>("/cheques"), []);
  const { state, refresh } = useBillingLoad(load);
  const changeCheque = async (cheque: Cheque, status: ChequeStatus) => {
    if (acting) return;
    setActing(cheque.id); setActionError(null);
    try { await patchFinance<Cheque>(`/cheques/${encodeURIComponent(cheque.id)}/status`, { status }); refresh(); }
    catch (error) { setActionError(describeError(error)); }
    finally { setActing(null); }
  };
  const columns: DataTableColumn<Cheque>[] = [
    { key: "number", header: "Número", render: (row) => row.number },
    { key: "issuer", header: "Emisor", render: (row) => row.issuer },
    { key: "dueDate", header: "Vencimiento", render: (row) => formatDate(row.dueDate) },
    { key: "amount", header: "Importe", align: "right", render: (row) => amountFormatter.format(row.amount) },
    { key: "status", header: "Estado", render: (row) => <StatusBadge status={row.status} map={statuses} /> },
    { key: "actions", header: "Acciones", render: (row) => <div className="flex flex-wrap gap-2">{actions[row.status].map((action) => <Button key={action.status} variant={action.status === "RECHAZADO" ? "danger" : "secondary"} disabled={acting !== null} onClick={() => void changeCheque(row, action.status)}>{action.label}</Button>)}</div> },
  ];
  return <section aria-label="Cheques"><Card>
    <CardHeader title="Cheques" subtitle="Seguimiento de cheques físicos" action={<div className="flex flex-wrap gap-2"><Button onClick={() => setFormOpen(true)}>Nuevo cheque</Button><Button variant="secondary" onClick={refresh}>Actualizar</Button></div>} />
    {actionError && <div className="px-5 pt-4"><Alert tone="error" onDismiss={() => setActionError(null)}>{actionError}</Alert></div>}
    <SectionContent state={state} onRetry={refresh} columns={columns} rows={state.data ?? []} emptyTitle="Sin cheques" emptySubtitle="No hay cheques físicos registrados para esta firma." />
    {formOpen && <CreateChequeForm describeError={describeError} onClose={() => setFormOpen(false)} onCreated={() => { setFormOpen(false); refresh(); }} />}
  </Card></section>;
}
