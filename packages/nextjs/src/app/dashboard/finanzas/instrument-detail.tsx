"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import {
  apiGet, downloadChequePhoto, downloadEcheqPhoto, listChequeHistory, listClients, listEcheqHistory, listSuppliers, type OutgoingPaymentDTO,
  uploadChequePhoto, uploadEcheqPhoto, type ClientDTO, type InstrumentStatusChange,
} from "@/api/client";
import { Alert } from "@/components/ui/feedback";
import { Button, Drawer } from "@/components/ui/primitives";
import { FilePicker } from "@/components/finanzas/file-picker";
import { amountFormatter, describeError, formatDate, type Cheque, type Echeq, type Payment } from "./billing-common";
import { destinationInvoiceLabel, linkedPaymentLabel, outgoingPaymentLabel } from "./instrument-labels";

type Instrument = Cheque | Echeq;
type DestinationInvoice = { id: string; number: string };
type Slot = "front" | "back" | "receipt";

const AMOUNT_AND_DATE = { amount: (value: number) => amountFormatter.format(value), date: formatDate };

function PhotoSlot({ instrument, slot, attached, onAttached }: { instrument: Instrument; slot: Slot; attached: boolean; onAttached: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [mime, setMime] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const label = slot === "front" ? "Frente" : slot === "back" ? "Dorso" : "Comprobante";
  useEffect(() => {
    if (!attached) return;
    let alive = true;
    let objectUrl: string | null = null;
    const download = slot === "receipt" ? downloadEcheqPhoto(instrument.id) : downloadChequePhoto(instrument.id, slot);
    download.then((blob) => {
      if (!alive) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
      setMime(blob.type);
    }).catch((failure: unknown) => { if (alive) setError(describeError(failure)); });
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [attached, instrument.id, slot, revision]);

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    const allowed = slot === "receipt" ? ["image/png", "image/jpeg", "image/webp", "application/pdf"] : ["image/png", "image/jpeg", "image/webp"];
    if (file.size > 6 * 1024 * 1024 || !allowed.includes(file.type)) {
      setError("Seleccioná un archivo PNG, JPEG o WebP" + (slot === "receipt" ? " o PDF" : "") + " de hasta 6 MB.");
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      if (slot === "receipt") await uploadEcheqPhoto(instrument.id, dataUrl);
      else await uploadChequePhoto(instrument.id, slot, dataUrl);
      onAttached();
      setRevision((value) => value + 1);
    } catch (failure) { setError(describeError(failure)); }
    finally { setBusy(false); }
  };
  return <div className="rounded-lg border border-agro-border p-3">
    <h5 className="mb-2 font-semibold">{label}</h5>
    {error && <Alert tone="error">{error}</Alert>}
    {attached ? url ? mime === "application/pdf" ? <a className="text-agro-green underline" href={url} target="_blank" rel="noopener noreferrer">Abrir PDF privado</a> :
      // Private bytes are downloaded with a bearer token; the object URL is revoked on unmount.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt={`${label} del instrumento`} className="max-h-64 w-full object-contain" /> : <p className="text-sm text-ink-soft">Cargando archivo privado…</p> :
      <FilePicker label={`Subir ${label.toLowerCase()}`} disabled={busy}
        accept={slot === "receipt" ? "image/png,image/jpeg,image/webp,application/pdf" : "image/png,image/jpeg,image/webp"}
        allowedTypes={slot === "receipt" ? "PNG, JPEG, WebP o PDF" : "PNG, JPEG o WebP"}
        onChange={(event) => void upload(event)} />}
  </div>;
}

export function InstrumentDetail({ instrument, kind, onClose }: { instrument: Instrument; kind: "cheque" | "echeq"; onClose: () => void }) {
  const [detail, setDetail] = useState<Instrument | null>(null);
  const [history, setHistory] = useState<InstrumentStatusChange[]>([]);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [outgoing, setOutgoing] = useState<OutgoingPaymentDTO | null>(null);
  const [supplierName, setSupplierName] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<DestinationInvoice | null>(null);
  const [clients, setClients] = useState<ClientDTO[]>([]);
  // Until the links are fetched a missing detail is "loading", not "could not be loaded".
  const [linksLoaded, setLinksLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attached, setAttached] = useState<Partial<Record<Slot, boolean>>>({});
  const id = instrument.id;
  useEffect(() => {
    let alive = true;
    const path = kind === "cheque" ? "/cheques" : "/echeqs";
    Promise.all([
      apiGet<Instrument>(`${path}/${encodeURIComponent(id)}`),
      kind === "cheque" ? listChequeHistory(id) : listEcheqHistory(id),
    ]).then(async ([record, changes]) => {
      if (!alive) return;
      setDetail(record); setHistory([...changes].sort((a, b) => a.changedAt.localeCompare(b.changedAt)));
      if (kind === "echeq" && (record as Echeq).outgoingPaymentId) {
        const [paid, suppliers] = await Promise.all([
          apiGet<OutgoingPaymentDTO>(`/outgoing-payments/${encodeURIComponent((record as Echeq).outgoingPaymentId!)}`),
          listSuppliers(),
        ]);
        if (alive) { setOutgoing(paid); setSupplierName(suppliers.find((item) => item.id === paid.supplierId)?.name ?? null); }
      }
      if (record.paymentId || record.invoiceId) {
        const [payments, invoices, clientRows] = await Promise.all([
          record.paymentId ? apiGet<Payment[]>("/payments") : Promise.resolve([]),
          record.invoiceId ? apiGet<DestinationInvoice[]>("/invoices") : Promise.resolve([]),
          // Only names the client; without the list the drawer still shows the rest.
          record.paymentId ? listClients().catch((): ClientDTO[] => []) : Promise.resolve([]),
        ]);
        if (alive) { setPayment(payments.find((item) => item.id === record.paymentId) ?? null);
          setInvoice(invoices.find((item) => item.id === record.invoiceId) ?? null); setClients(clientRows); }
      }
    }).catch((failure: unknown) => { if (alive) setError(describeError(failure)); })
      .finally(() => { if (alive) setLinksLoaded(true); });
    return () => { alive = false; };
  }, [id, kind]);
  const current = detail ?? instrument;
  const isCheque = kind === "cheque";
  const cheque = isCheque ? current as Cheque : null;
  const echeq = !isCheque ? current as Echeq : null;
  return <Drawer open onClose={onClose} title={isCheque ? `Cheque ${cheque?.number}` : `eCheq ${echeq?.code}`} subtitle="Detalle y auditoría del instrumento">
    <div className="space-y-6 p-5 text-sm text-ink">
      {error && <Alert tone="error">{error}</Alert>}
      <dl className="grid grid-cols-2 gap-3">
        {[
          ["Emisor", current.issuer], ["Vencimiento", formatDate(current.dueDate)], ["Importe", amountFormatter.format(current.amount)], ["Estado", current.status],
          ...(cheque ? [["Banco", cheque.bank ?? "—"], ["Recibido", cheque.receivedAt ? formatDate(cheque.receivedAt) : "—"]] : [["Tipo", echeq?.direction === "RECIBIDO" ? "Recibido" : "Emitido"], ["Conciliación", echeq?.settlementDate ? formatDate(echeq.settlementDate) : "—"]]),
          ["Notas", current.notes ?? "—"],
        ].map(([label, value]) => <div key={label}><dt className="text-ink-soft">{label}</dt><dd className="font-medium">{value}</dd></div>)}
      </dl>
      <section><h4 className="mb-3 font-semibold">Fotos privadas</h4><div className="space-y-3">
        {cheque ? (["front", "back"] as const).map((slot) => <PhotoSlot key={slot} instrument={current} slot={slot} attached={Boolean(attached[slot] || (slot === "front" ? cheque.frontPhotoKey : cheque.backPhotoKey))} onAttached={() => setAttached((prev) => ({ ...prev, [slot]: true }))} />) :
          <PhotoSlot instrument={current} slot="receipt" attached={Boolean(attached.receipt || echeq?.receiptPhotoKey)} onAttached={() => setAttached((prev) => ({ ...prev, receipt: true }))} />}
      </div></section>
      <section><h4 className="mb-2 font-semibold">Factura de destino</h4><p>{current.invoiceId && !linksLoaded ? "Cargando…" : destinationInvoiceLabel(current.invoiceId, invoice)}</p></section>
      <section><h4 className="mb-2 font-semibold">Cobro vinculado</h4>{current.paymentId ? payment ?
        <p>{linkedPaymentLabel(payment, clients, AMOUNT_AND_DATE)}</p> :
        <p>{linksLoaded ? "No se pudo cargar el detalle del cobro." : "Cargando…"}</p> : <p>Sin cobro vinculado.</p>}</section>
      {echeq?.direction === "EMITIDO" && <section><h4 className="mb-2 font-semibold">Pago saliente vinculado</h4>{echeq.outgoingPaymentId ? outgoing ?
        <p>{outgoingPaymentLabel(outgoing, supplierName, AMOUNT_AND_DATE)}</p> :
        <p>{linksLoaded ? "No se pudo cargar el detalle del pago saliente." : "Cargando…"}</p> : <p>Sin pago saliente vinculado.</p>}</section>}
      <section><h4 className="mb-2 font-semibold">Historial de estados</h4>{history.length ? <ol className="space-y-2">{history.map((change) => <li key={change.id} className="rounded-lg border border-agro-border p-3">
        {change.fromStatus} → {change.toStatus} · {change.changedBy} · {new Date(change.changedAt).toLocaleString("es-AR")}
        {change.reason && <p>Motivo: {change.reason}</p>}
      </li>)}</ol> : <p>Sin cambios de estado registrados.</p>}</section>
      <Button variant="secondary" onClick={onClose}>Cerrar</Button>
    </div>
  </Drawer>;
}
