"use client";

import { useCallback, useState } from "react";
import { apiGet, listClients, type ClientDTO } from "@/api/client";
import { CreatePaymentForm } from "@/components/finanzas/create-forms";
import { Button, Card, CardHeader, StatusBadge, type StatusMap } from "@/components/ui/primitives";
import { type DataTableColumn } from "@/components/ui/table";
import { amountFormatter, describeError, formatDate, SectionContent, useBillingLoad, type Invoice, type Payment, type PaymentKind } from "./billing-common";
import { FinanzasPager, useFinanzasPagination } from "./pagination";

const paymentKinds: StatusMap<PaymentKind> = {
  FACTURADO: { label: "Facturado", tone: "green" }, INFORMAL: { label: "Informal", tone: "wheat" },
};
const paymentMethods: Record<Payment["method"], string> = {
  EFECTIVO: "Efectivo", TRANSFERENCIA: "Transferencia", CHEQUE: "Cheque", ECHEQ: "eCheq",
};

export function CobrosSection() {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Payment | null>(null);
  const [kind, setKind] = useState<PaymentKind | "">("");
  // Fetch the full collections: the strip must not change when the table is filtered.
  const load = useCallback(async () => {
    const [payments, invoices, clients] = await Promise.all([
      apiGet<Payment[]>("/payments"), apiGet<Invoice[]>("/invoices"), listClients(),
    ]);
    return { payments, invoices, clients };
  }, []);
  const { state, refresh } = useBillingLoad(load);
  const filteredPayments = state.data?.payments.filter((payment) => !kind || payment.kind === kind) ?? [];
  const pagination = useFinanzasPagination(filteredPayments);
  const clientNames = new Map(state.data?.clients.map((client: ClientDTO) => [client.id, client.name]) ?? []);
  const columns: DataTableColumn<Payment>[] = [
    { key: "client", header: "Cliente", render: (row) => clientNames.get(row.clientId) ?? row.clientId },
    { key: "kind", header: "Tipo", render: (row) => <StatusBadge status={row.kind} map={paymentKinds} /> },
    { key: "method", header: "Medio", render: (row) => paymentMethods[row.method] },
    { key: "amount", header: "Importe", align: "right", render: (row) => amountFormatter.format(row.amount) },
    { key: "date", header: "Fecha", render: (row) => formatDate(row.date) },
    { key: "usdRate", header: "Cotización USD", render: (row) => row.usdRate === null ? "sin cotización" : amountFormatter.format(row.usdRate) },
    { key: "actions", header: "Acciones", render: (row) => <Button variant="secondary" onClick={() => setEditing(row)}>Editar</Button> },
  ];
  const facturado = state.data?.invoices.reduce((sum, invoice) => sum + invoice.totalAmount, 0);
  // "Cobrado" must count only the payments imputed to an invoice. An informal
  // payment is money that arrived without an invoice, and counting it here would
  // make the pending amount of an unpaid invoice look smaller than it is.
  const cobradoFacturado = state.data?.payments
    .filter((payment) => payment.kind === "FACTURADO")
    .reduce((sum, payment) => sum + payment.amount, 0);
  const cobradoInformal = state.data?.payments
    .filter((payment) => payment.kind === "INFORMAL")
    .reduce((sum, payment) => sum + payment.amount, 0);
  const totals = [
    { label: "Facturado", value: facturado },
    { label: "Cobrado (facturado)", value: cobradoFacturado },
    {
      label: "Pendiente",
      value:
        facturado === undefined || cobradoFacturado === undefined
          ? undefined
          : Math.max(0, facturado - cobradoFacturado),
    },
    { label: "Cobrado informal", value: cobradoInformal },
  ];
  return <section aria-label="Cobros"><Card>
    <CardHeader title="Cobros" subtitle="Ingresos facturados e informales de esta firma" action={<div className="flex flex-wrap gap-2"><Button onClick={() => setFormOpen(true)} disabled={!state.data?.clients.length}>Nuevo cobro</Button><Button variant="secondary" onClick={refresh}>Actualizar</Button></div>} />
    <div className="grid gap-3 px-5 pt-4 sm:grid-cols-3" aria-label="Situación de cobro" aria-busy={state.loading}>
      {totals.map(({ label, value }) => <div key={label} className="rounded-lg border border-agro-border bg-base-subtle/40 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{label}</p><p className="mt-1 text-lg font-semibold text-ink">{value === undefined ? "—" : amountFormatter.format(value)}</p></div>)}
    </div>
    <div className="px-5 pt-4"><label htmlFor="payment-kind-filter" className="mr-2 text-sm text-ink-soft">Tipo de cobro</label><select id="payment-kind-filter" value={kind} onChange={(event) => { setKind(event.target.value as PaymentKind | ""); pagination.setPage(1); }} className="rounded-lg border border-agro-border bg-card px-3 py-2 text-sm text-ink"><option value="">Todos</option><option value="FACTURADO">Facturados</option><option value="INFORMAL">Informales</option></select></div>
    <SectionContent state={state} onRetry={refresh} columns={columns} rows={pagination.rows} emptyTitle={state.data?.payments.length ? "Sin resultados para los filtros" : "Sin cobros"} emptySubtitle={state.data?.payments.length ? "Probá con otro tipo de cobro." : "No hay cobros registrados para esta firma."} />
    <FinanzasPager {...pagination} loading={state.loading} />
    {(formOpen || editing) && <CreatePaymentForm key={editing?.id ?? "new"} clients={state.data?.clients ?? []} invoices={state.data?.invoices ?? []} payments={state.data?.payments ?? []} edit={editing ?? undefined} describeError={describeError} onClose={() => { setFormOpen(false); setEditing(null); }} onCreated={() => { setFormOpen(false); setEditing(null); refresh(); }} />}
  </Card></section>;
}
