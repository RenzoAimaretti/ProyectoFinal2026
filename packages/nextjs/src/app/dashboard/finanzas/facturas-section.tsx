"use client";

import { useCallback, useState } from "react";
import { apiGet, listClients, type ClientDTO } from "@/api/client";
import { CreateInvoiceForm } from "@/components/finanzas/create-forms";
import { Button, Card, CardHeader, StatusBadge, type StatusMap } from "@/components/ui/primitives";
import { type DataTableColumn } from "@/components/ui/table";
import { amountFormatter, describeError, formatDate, SectionContent, useBillingLoad, type Invoice, type InvoiceStatus } from "./billing-common";
import { FinanzasPager, useFinanzasPagination } from "./pagination";

const invoiceStatuses: StatusMap<InvoiceStatus> = {
  EMITIDA: { label: "Emitida", tone: "wheat" }, COBRADA: { label: "Cobrada", tone: "green" }, ANULADA: { label: "Anulada", tone: "earth" },
};

export function FacturasSection() {
  const [formOpen, setFormOpen] = useState(false);
  const load = useCallback(async () => {
    const [invoices, clients] = await Promise.all([apiGet<Invoice[]>("/invoices"), listClients()]);
    return { invoices, clients };
  }, []);
  const { state, refresh } = useBillingLoad(load);
  const pagination = useFinanzasPagination(state.data?.invoices ?? []);
  const clientNames = new Map(state.data?.clients.map((client: ClientDTO) => [client.id, client.name]) ?? []);
  const columns: DataTableColumn<Invoice>[] = [
    { key: "number", header: "Número", render: (row) => row.number },
    { key: "client", header: "Cliente", render: (row) => clientNames.get(row.clientId) ?? row.clientId },
    { key: "issueDate", header: "Emisión", render: (row) => formatDate(row.issueDate) },
    { key: "total", header: "Total", align: "right", render: (row) => amountFormatter.format(row.totalAmount) },
    { key: "status", header: "Estado", render: (row) => <StatusBadge status={row.status} map={invoiceStatuses} /> },
  ];
  return <section aria-label="Facturas"><Card>
    <CardHeader title="Facturas" subtitle="Facturas emitidas por esta firma" action={<div className="flex flex-wrap gap-2"><Button onClick={() => setFormOpen(true)} disabled={!state.data?.clients.length}>Nueva factura</Button><Button variant="secondary" onClick={refresh}>Actualizar</Button></div>} />
    <SectionContent state={state} onRetry={refresh} columns={columns} rows={pagination.rows} emptyTitle="Sin facturas" emptySubtitle="Todavía no hay facturas registradas para esta firma." />
    <FinanzasPager {...pagination} loading={state.loading} />
    {formOpen && <CreateInvoiceForm clients={state.data?.clients ?? []} describeError={describeError} onClose={() => setFormOpen(false)} onCreated={() => { setFormOpen(false); refresh(); }} />}
  </Card></section>;
}
