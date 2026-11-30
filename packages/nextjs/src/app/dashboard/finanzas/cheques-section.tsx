"use client";

import { useCallback, useState } from "react";
import { apiGet, listClients, setInstrumentPayment, type ClientDTO } from "@/api/client";
import { CreateChequeForm, CreatePaymentForm } from "@/components/finanzas/create-forms";
import { TextareaField } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { Button, Card, CardHeader, Modal, StatusBadge, type StatusMap } from "@/components/ui/primitives";
import { type DataTableColumn } from "@/components/ui/table";
import { amountFormatter, describeError, formatDate, patchFinance, SectionContent, useBillingLoad, type Cheque, type ChequeStatus, type Invoice } from "./billing-common";
import { InstrumentDetail } from "./instrument-detail";
import { FinanzasPager, useFinanzasPagination } from "./pagination";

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
  const [selected, setSelected] = useState<Cheque | null>(null);
  const [rejecting, setRejecting] = useState<Cheque | null>(null);
  const [reason, setReason] = useState("");
  const [collectionOffer, setCollectionOffer] = useState<Cheque | null>(null);
  const [collectionData, setCollectionData] = useState<{ clients: ClientDTO[]; invoices: Invoice[]; cheque: Cheque; clientId: string; invoiceId: string } | null>(null);
  const load = useCallback(() => apiGet<Cheque[]>("/cheques"), []);
  const { state, refresh } = useBillingLoad(load);
  const pagination = useFinanzasPagination(state.data ?? []);
  const changeCheque = async (cheque: Cheque, status: ChequeStatus, rejectionReason?: string) => {
    if (acting) return;
    setActing(cheque.id); setActionError(null);
    try {
      const updated = await patchFinance<Cheque>(`/cheques/${encodeURIComponent(cheque.id)}/status`, { status, ...(status === "RECHAZADO" ? { reason: rejectionReason ?? "" } : {}) });
      setRejecting(null); setReason(""); refresh();
      if (status === "COBRADO" && !updated.paymentId) setCollectionOffer(updated);
    }
    catch (error) { setActionError(describeError(error)); }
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
      setCollectionData({ clients, invoices, cheque: collectionOffer, clientId: invoice.clientId, invoiceId: invoice.id });
      setCollectionOffer(null);
    } catch (error) { setActionError(describeError(error)); }
  };
  const linkCollection = async (cheque: Cheque, paymentId: string) => {
    try {
      const updated = await setInstrumentPayment<Cheque>("cheques", cheque.id, paymentId);
      setSelected((current) => current?.id === cheque.id ? updated : current);
    } catch (error) {
      setActionError(`El cobro se registró (ID ${paymentId}), pero no se pudo vincular al cheque: ${describeError(error)}`);
    } finally {
      refresh();
    }
  };
  const columns: DataTableColumn<Cheque>[] = [
    { key: "number", header: "Número", render: (row) => row.number },
    { key: "issuer", header: "Emisor", render: (row) => row.issuer },
    { key: "dueDate", header: "Vencimiento", render: (row) => formatDate(row.dueDate) },
    { key: "amount", header: "Importe", align: "right", render: (row) => amountFormatter.format(row.amount) },
    { key: "status", header: "Estado", render: (row) => <StatusBadge status={row.status} map={statuses} /> },
    { key: "actions", header: "Acciones", render: (row) => <div className="flex flex-wrap gap-2" onClick={(event) => event.stopPropagation()}><Button variant="secondary" onClick={() => setSelected(row)}>Ver detalle</Button>{actions[row.status].map((action) => <Button key={action.status} variant={action.status === "RECHAZADO" ? "danger" : "secondary"} disabled={acting !== null} onClick={() => action.status === "RECHAZADO" ? (setActionError(null), setRejecting(row), setReason("")) : void changeCheque(row, action.status)}>{action.label}</Button>)}</div> },
  ];
  return <section aria-label="Cheques"><Card>
    <CardHeader title="Cheques" subtitle="Seguimiento de cheques físicos" action={<div className="flex flex-wrap gap-2"><Button onClick={() => setFormOpen(true)}>Nuevo cheque</Button><Button variant="secondary" onClick={refresh}>Actualizar</Button></div>} />
    {actionError && <div className="px-5 pt-4"><Alert tone="error" onDismiss={() => setActionError(null)}>{actionError}</Alert></div>}
    <SectionContent state={state} onRetry={refresh} columns={columns} rows={pagination.rows} onRowClick={setSelected} emptyTitle="Sin cheques" emptySubtitle="No hay cheques físicos registrados para esta firma." />
    <FinanzasPager {...pagination} loading={state.loading} />
    {selected && <InstrumentDetail key={`${selected.id}:${selected.paymentId ?? ""}`} kind="cheque" instrument={selected} onClose={() => setSelected(null)} />}
    {rejecting && <Modal open title={`Rechazar cheque ${rejecting.number}`} onClose={() => setRejecting(null)}><div className="space-y-4 p-5">{actionError && <Alert tone="error">{actionError}</Alert>}<p className="text-sm">Indicá el motivo del rechazo (obligatorio).</p><TextareaField label="Motivo" value={reason} onChange={(event) => setReason(event.target.value)} /><div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setRejecting(null)}>Cancelar</Button><Button variant="danger" disabled={acting !== null} onClick={() => void changeCheque(rejecting, "RECHAZADO", reason)}>Confirmar rechazo</Button></div></div></Modal>}
    {collectionOffer && <Modal open title="Registrar cobro del cheque" onClose={() => setCollectionOffer(null)}><div className="space-y-4 p-5">{actionError && <Alert tone="error">{actionError}</Alert>}<p>{collectionOffer.invoiceId ? `Cheque ${collectionOffer.number} cobrado por ${amountFormatter.format(collectionOffer.amount)}. ¿Querés registrar el cobro ahora? No se creará nada sin tu confirmación.` : `El cheque ${collectionOffer.number} no tiene factura de destino: no se puede determinar su cliente ni ofrecer un cobro seguro desde este cheque. No se registró ningún cobro.`}</p><div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setCollectionOffer(null)}>{collectionOffer.invoiceId ? "Ahora no" : "Entendido"}</Button>{collectionOffer.invoiceId && <Button onClick={() => void offerCollection()}>Preparar cobro</Button>}</div></div></Modal>}
    {collectionData && <CreatePaymentForm clients={collectionData.clients} invoices={collectionData.invoices} fixed={{ clientId: collectionData.clientId, invoiceId: collectionData.invoiceId, amount: collectionData.cheque.amount, date: new Date().toISOString().slice(0, 10), method: "CHEQUE" }} describeError={describeError} onClose={() => setCollectionData(null)} onCreated={(payment) => { const cheque = collectionData.cheque; setCollectionData(null); void linkCollection(cheque, payment.id); }} />}
    {formOpen && <CreateChequeForm describeError={describeError} onClose={() => { setFormOpen(false); refresh(); }} onCreated={() => { setFormOpen(false); refresh(); }} />}
  </Card></section>;
}
