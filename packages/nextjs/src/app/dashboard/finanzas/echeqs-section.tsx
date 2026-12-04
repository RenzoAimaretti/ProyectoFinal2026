"use client";

import { useCallback, useState } from "react";
import { apiGet, listClients, listSuppliers, setEcheqOutgoingPayment, setInstrumentPayment, type ClientDTO, type SupplierDTO } from "@/api/client";
import { OutgoingPaymentForm } from "@/components/finanzas/outgoing-forms";
import { CreateEcheqForm, CreatePaymentForm } from "@/components/finanzas/create-forms";
import { Alert } from "@/components/ui/feedback";
import { Button, Card, CardHeader, Modal, StatusBadge, type StatusMap } from "@/components/ui/primitives";
import { type DataTableColumn } from "@/components/ui/table";
import { amountFormatter, describeError, formatDate, patchFinance, SectionContent, useBillingLoad, type Echeq, type EcheqStatus, type Invoice } from "./billing-common";
import { InstrumentDetail } from "./instrument-detail";
import { Pager, usePagination } from "@/components/ui/pagination";

const statuses: StatusMap<EcheqStatus> = {
  PENDIENTE: { label: "Pendiente", tone: "wheat" }, ACREDITADO: { label: "Acreditado", tone: "green" },
  DEBITADO: { label: "Debitado", tone: "green" }, RECHAZADO: { label: "Rechazado", tone: "earth" },
};

export function EcheqsSection() {
  const [formOpen, setFormOpen] = useState(false);
  const [selected, setSelected] = useState<Echeq | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [collectionOffer, setCollectionOffer] = useState<Echeq | null>(null);
  const [outgoingOffer, setOutgoingOffer] = useState<Echeq | null>(null);
  const [outgoingData, setOutgoingData] = useState<{ echeq: Echeq; suppliers: SupplierDTO[] } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [collectionData, setCollectionData] = useState<{ clients: ClientDTO[]; invoices: Invoice[]; echeq: Echeq; clientId: string; invoiceId: string } | null>(null);
  const loadPending = useCallback(() => apiGet<Echeq[]>("/echeqs/pending"), []);
  const loadSettled = useCallback(async () => {
    const groups = await Promise.all(["ACREDITADO", "DEBITADO", "RECHAZADO"].map((status) => apiGet<Echeq[]>(`/echeqs?status=${status}`)));
    return groups.flat();
  }, []);
  const pending = useBillingLoad(loadPending);
  const settled = useBillingLoad(loadSettled);
  const pendingPagination = usePagination([...(pending.state.data ?? [])].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id)));
  const settledPagination = usePagination(settled.state.data ?? []);
  const refresh = () => { pending.refresh(); settled.refresh(); };
  const resolve = async (echeq: Echeq, reject: boolean) => {
    if (acting) return;
    setActing(echeq.id); setActionError(null);
    try {
      const path = `/echeqs/${encodeURIComponent(echeq.id)}/${reject ? "reject" : "conciliate"}`;
      const body = reject ? {} : { status: echeq.direction === "RECIBIDO" ? "ACREDITADO" : "DEBITADO", settlementDate: new Date().toISOString() };
      const updated = await patchFinance<Echeq>(path, body);
      refresh();
      setSelected((current) => current?.id === echeq.id ? updated : current);
      if (!reject && updated.direction === "EMITIDO" && updated.status === "DEBITADO" && !updated.outgoingPaymentId) setOutgoingOffer(updated);
      if (!reject && updated.direction === "RECIBIDO" && updated.status === "ACREDITADO" && !updated.paymentId) setCollectionOffer(updated);
    } catch (error) { setActionError(describeError(error)); }
    finally { setActing(null); }
  };
  const offerCollection = async () => {
    if (!collectionOffer?.invoiceId) return;
    try {
      const [clients, invoices] = await Promise.all([listClients(), apiGet<Invoice[]>("/invoices")]);
      const invoice = invoices.find((item) => item.id === collectionOffer.invoiceId && item.status !== "ANULADA");
      if (!invoice || !clients.some((client) => client.id === invoice.clientId)) {
        setActionError("No se puede registrar el cobro: la factura de destino o su cliente ya no está disponible en esta firma.");
        return;
      }
      setCollectionData({ clients, invoices, echeq: collectionOffer, clientId: invoice.clientId, invoiceId: invoice.id });
      setCollectionOffer(null);
    } catch (error) { setActionError(describeError(error)); }
  };
  const prepareOutgoing = async () => {
    if (!outgoingOffer || preparing) return;
    setPreparing(true); setActionError(null);
    try {
      const suppliers = await listSuppliers();
      if (!suppliers.some((item) => item.active)) { setActionError("No hay proveedores activos. Cargá uno en Egresos → Proveedores antes de registrar el pago."); return; }
      setOutgoingData({ echeq: outgoingOffer, suppliers }); setOutgoingOffer(null);
    } catch (error) { setActionError(describeError(error)); }
    finally { setPreparing(false); }
  };
  const linkOutgoing = async (echeq: Echeq, paymentId: string) => {
    try {
      const updated = await setEcheqOutgoingPayment(echeq.id, paymentId) as Echeq;
      setSelected((current) => current?.id === echeq.id ? updated : current);
    } catch (error) {
      setActionError(`El pago se registró (ID ${paymentId}), pero no se pudo vincular al eCheq: ${describeError(error)}`);
    } finally { refresh(); }
  };
  const linkCollection = async (echeq: Echeq, paymentId: string) => {
    try {
      const updated = await setInstrumentPayment<Echeq>("echeqs", echeq.id, paymentId);
      setSelected((current) => current?.id === echeq.id ? updated : current);
    } catch (error) {
      setActionError(`El cobro se registró (ID ${paymentId}), pero no se pudo vincular al eCheq: ${describeError(error)}`);
    } finally { refresh(); }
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
      <SectionContent state={pending.state} onRetry={pending.refresh} columns={pendingColumns} rows={pendingPagination.rows} onRowClick={setSelected} emptyTitle="Sin eCheqs pendientes" emptySubtitle="No hay eCheqs pendientes de conciliación." />
      <Pager {...pendingPagination} loading={pending.state.loading} />
    </Card>
    <Card><CardHeader title="eCheqs conciliados" subtitle="Instrumentos acreditados, debitados y rechazados" action={<Button variant="secondary" onClick={settled.refresh}>Actualizar</Button>} />
      <SectionContent state={settled.state} onRetry={settled.refresh} columns={settledColumns} rows={settledPagination.rows} onRowClick={setSelected} emptyTitle="Sin eCheqs conciliados" emptySubtitle="Todavía no hay eCheqs conciliados." />
      <Pager {...settledPagination} loading={settled.state.loading} />
    </Card>
    {selected && <InstrumentDetail key={`${selected.id}:${selected.paymentId ?? ""}:${selected.outgoingPaymentId ?? ""}:${selected.status}`} kind="echeq" instrument={selected} onClose={() => setSelected(null)} />}
    {outgoingOffer && <Modal open title="Registrar pago del eCheq emitido" onClose={() => { if (!preparing) { setOutgoingOffer(null); setActionError(null); } }}><div className="space-y-4 p-5">{actionError && <Alert tone="error">{actionError}</Alert>}<p>El eCheq {outgoingOffer.code} fue debitado. ¿Querés registrar el pago y vincularlo ahora? El emisor no identifica a un proveedor; lo elegirás de la lista. No se creará nada sin tu confirmación.</p><div className="flex justify-end gap-2"><Button variant="secondary" disabled={preparing} onClick={() => { setOutgoingOffer(null); setActionError(null); }}>Ahora no</Button><Button disabled={preparing} onClick={() => void prepareOutgoing()}>{preparing ? "Cargando…" : "Preparar pago"}</Button></div></div></Modal>}
    {outgoingData && <OutgoingPaymentForm suppliers={outgoingData.suppliers} fixed={{ date: outgoingData.echeq.settlementDate ?? new Date().toISOString(), amount: outgoingData.echeq.amount, echeqCode: outgoingData.echeq.code }} onClose={() => setOutgoingData(null)} onCreated={(payment) => { const echeq = outgoingData.echeq; setOutgoingData(null); void linkOutgoing(echeq, payment.id); }} />}
    {collectionOffer && <Modal open title="Registrar cobro del eCheq" onClose={() => setCollectionOffer(null)}><div className="space-y-4 p-5">{actionError && <Alert tone="error">{actionError}</Alert>}<p>{collectionOffer.invoiceId ? `eCheq ${collectionOffer.code} acreditado por ${amountFormatter.format(collectionOffer.amount)}. ¿Querés registrar el cobro ahora? No se creará nada sin tu confirmación.` : `El eCheq ${collectionOffer.code} no tiene factura de destino: no se puede determinar su cliente ni ofrecer un cobro seguro desde este eCheq. No se registró ningún cobro.`}</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setCollectionOffer(null)}>{collectionOffer.invoiceId ? "Ahora no" : "Entendido"}</Button>{collectionOffer.invoiceId && <Button onClick={() => void offerCollection()}>Preparar cobro</Button>}</div></div></Modal>}
    {collectionData && <CreatePaymentForm clients={collectionData.clients} invoices={collectionData.invoices} fixed={{ clientId: collectionData.clientId, invoiceId: collectionData.invoiceId, amount: collectionData.echeq.amount, date: new Date().toISOString().slice(0, 10), method: "ECHEQ" }} describeError={describeError} onClose={() => setCollectionData(null)} onCreated={(payment) => { const echeq = collectionData.echeq; setCollectionData(null); void linkCollection(echeq, payment.id); }} />}
    {formOpen && <CreateEcheqForm describeError={describeError} onClose={() => { setFormOpen(false); refresh(); }} onCreated={() => { setFormOpen(false); refresh(); }} />}
  </section>;
}
