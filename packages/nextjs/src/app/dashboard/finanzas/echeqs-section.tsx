"use client";

import { useCallback, useState } from "react";
import { apiGet } from "@/api/client";
import { CreateEcheqForm } from "@/components/finanzas/create-forms";
import { Alert } from "@/components/ui/feedback";
import { Button, Card, CardHeader, StatusBadge, type StatusMap } from "@/components/ui/primitives";
import { type DataTableColumn } from "@/components/ui/table";
import { amountFormatter, describeError, formatDate, patchFinance, SectionContent, useBillingLoad, type Echeq, type EcheqStatus } from "./billing-common";
import { InstrumentDetail } from "./instrument-detail";

const statuses: StatusMap<EcheqStatus> = {
  PENDIENTE: { label: "Pendiente", tone: "wheat" }, ACREDITADO: { label: "Acreditado", tone: "green" },
  DEBITADO: { label: "Debitado", tone: "green" }, RECHAZADO: { label: "Rechazado", tone: "earth" },
};

export function EcheqsSection() {
  const [formOpen, setFormOpen] = useState(false);
  const [selected, setSelected] = useState<Echeq | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const loadPending = useCallback(() => apiGet<Echeq[]>("/echeqs/pending"), []);
  const loadSettled = useCallback(async () => {
    const groups = await Promise.all(["ACREDITADO", "DEBITADO", "RECHAZADO"].map((status) => apiGet<Echeq[]>(`/echeqs?status=${status}`)));
    return groups.flat();
  }, []);
  const pending = useBillingLoad(loadPending);
  const settled = useBillingLoad(loadSettled);
  const refresh = () => { pending.refresh(); settled.refresh(); };
  const resolve = async (echeq: Echeq, reject: boolean) => {
    if (acting) return;
    setActing(echeq.id); setActionError(null);
    try {
      const path = `/echeqs/${encodeURIComponent(echeq.id)}/${reject ? "reject" : "conciliate"}`;
      const body = reject ? {} : { status: echeq.direction === "RECIBIDO" ? "ACREDITADO" : "DEBITADO", settlementDate: new Date().toISOString() };
      await patchFinance<Echeq>(path, body);
      refresh();
    } catch (error) { setActionError(describeError(error)); }
    finally { setActing(null); }
  };
  const commonColumns: DataTableColumn<Echeq>[] = [
    { key: "code", header: "Código", render: (row) => row.code },
    { key: "issuer", header: "Emisor", render: (row) => row.issuer },
    { key: "direction", header: "Tipo", render: (row) => row.direction === "RECIBIDO" ? "Recibido" : "Emitido" },
    { key: "dueDate", header: "Vencimiento", render: (row) => formatDate(row.dueDate) },
    { key: "amount", header: "Importe", align: "right", render: (row) => amountFormatter.format(row.amount) },
    { key: "status", header: "Estado", render: (row) => <StatusBadge status={row.status} map={statuses} /> },
  ];
  const pendingColumns: DataTableColumn<Echeq>[] = [
    ...commonColumns.map((column) => column.key === "dueDate" ? { ...column, render: (row: Echeq) => <span>{formatDate(row.dueDate)} {row.overdue && <span className="font-semibold text-danger">· Vencido</span>}</span> } : column),
    { key: "actions", header: "Acciones", render: (row) => <div className="flex flex-wrap gap-2" onClick={(event) => event.stopPropagation()}><Button variant="secondary" onClick={() => setSelected(row)}>Ver detalle</Button><Button disabled={acting !== null} onClick={() => void resolve(row, false)}> {row.direction === "RECIBIDO" ? "Acreditar" : "Debitar"}</Button><Button variant="danger" disabled={acting !== null} onClick={() => void resolve(row, true)}>Rechazar</Button></div> },
  ];
  const settledColumns: DataTableColumn<Echeq>[] = [
    ...commonColumns,
    { key: "settlementDate", header: "Fecha de conciliación", render: (row) => row.settlementDate ? formatDate(row.settlementDate) : "—" },
    { key: "actions", header: "Acciones", render: (row) => <div onClick={(event) => event.stopPropagation()}><Button variant="secondary" onClick={() => setSelected(row)}>Ver detalle</Button></div> },
  ];
  return <section aria-label="eCheqs" className="space-y-5">
    <Card><CardHeader title="eCheqs pendientes" subtitle="Ordenados por vencimiento para su conciliación" action={<div className="flex flex-wrap gap-2"><Button onClick={() => setFormOpen(true)}>Nuevo eCheq</Button><Button variant="secondary" onClick={refresh}>Actualizar</Button></div>} />
      {actionError && <div className="px-5 pt-4"><Alert tone="error" onDismiss={() => setActionError(null)}>{actionError}</Alert></div>}
      <SectionContent state={pending.state} onRetry={pending.refresh} columns={pendingColumns} rows={[...(pending.state.data ?? [])].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id))} onRowClick={setSelected} emptyTitle="Sin eCheqs pendientes" emptySubtitle="No hay eCheqs pendientes de conciliación." />
    </Card>
    <Card><CardHeader title="eCheqs conciliados" subtitle="Instrumentos acreditados, debitados y rechazados" action={<Button variant="secondary" onClick={settled.refresh}>Actualizar</Button>} />
      <SectionContent state={settled.state} onRetry={settled.refresh} columns={settledColumns} rows={settled.state.data ?? []} onRowClick={setSelected} emptyTitle="Sin eCheqs conciliados" emptySubtitle="Todavía no hay eCheqs conciliados." />
    </Card>
    {selected && <InstrumentDetail kind="echeq" instrument={selected} onClose={() => setSelected(null)} />}
    {formOpen && <CreateEcheqForm describeError={describeError} onClose={() => setFormOpen(false)} onCreated={() => { setFormOpen(false); refresh(); }} />}
  </section>;
}
