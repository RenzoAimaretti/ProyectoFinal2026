"use client";

import { useEffect, useState, type FormEvent } from "react";
import { apiGet, apiPost, listClients, updatePayment, uploadChequePhoto, uploadEcheqPhoto, type ClientDTO } from "@/api/client";
import { amountFormatter, formatDate } from "@/app/dashboard/finanzas/billing-common";
import { invoiceOptionLabel, paymentOptionLabel } from "@/app/dashboard/finanzas/instrument-labels";
import { Alert } from "@/components/ui/feedback";
import { SelectField, TextareaField, TextField } from "@/components/ui/form";
import { Button, Modal } from "@/components/ui/primitives";
import { FilePicker } from "./file-picker";

type FormCallbacks = { onClose: () => void; onCreated: () => void; describeError: (error: unknown) => string };
type LineItem = { key: number; lotId: string; taskId: string; description: string; quantity: string; unitPrice: string };
const newItem = (key: number): LineItem => ({ key, lotId: "", taskId: "", description: "", quantity: "1", unitPrice: "" });
type Farm = { id: string; clientId: string; name: string };
type Lot = { id: string; farmId: string; name: string };
type Task = { id: string; lotId: string; laborTypeId: string };
type LaborType = { id: string; name: string };
type TaskCatalog = { farms: Farm[]; lots: Lot[]; tasks: Task[]; laborTypes: LaborType[] };

export function CreateInvoiceForm({ clients, onClose, onCreated, describeError }: FormCallbacks & { clients: ClientDTO[] }) {
  const [clientId, setClientId] = useState("");
  const [number, setNumber] = useState("");
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<LineItem[]>([newItem(0)]);
  const [nextKey, setNextKey] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [catalog, setCatalog] = useState<TaskCatalog | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([
      apiGet<Farm[]>("/farms"), apiGet<Lot[]>("/lots"),
      apiGet<Task[]>("/tasks"), apiGet<LaborType[]>("/labor-types"),
    ]).then(([farms, lots, tasks, laborTypes]) => {
      if (alive) { setCatalog({ farms, lots, tasks, laborTypes }); setCatalogLoading(false); }
    }).catch((failure: unknown) => {
      if (alive) { setCatalogError(describeError(failure)); setCatalogLoading(false); }
    });
    return () => { alive = false; };
  }, [describeError]);

  const clientFarms = catalog?.farms.filter((farm) => farm.clientId === clientId) ?? [];
  const farmNames = new Map(clientFarms.map((farm) => [farm.id, farm.name]));
  const clientLots = catalog?.lots.filter((lot) => farmNames.has(lot.farmId)) ?? [];
  const laborNames = new Map(catalog?.laborTypes.map((labor) => [labor.id, labor.name]) ?? []);

  const updateItem = (key: number, changes: Partial<LineItem>) => {
    setItems((current) => current.map((item) => item.key === key ? { ...item, ...changes } : item));
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setError(null);
    if (!clientId || !clients.some((client) => client.id === clientId)) {
      setError("Seleccioná un cliente.");
      return;
    }
    if (!items.length) {
      setError("Agregá al menos un concepto.");
      return;
    }
    if (items.some((item) => !item.description.trim() || !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0 ||
      !Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) <= 0)) {
      setError("Cada concepto necesita una descripción, cantidad y precio unitario mayores a cero.");
      return;
    }
    if (items.some((item) => item.taskId && (!clientLots.some((lot) => lot.id === item.lotId) ||
      !catalog?.tasks.some((task) => task.id === item.taskId && task.lotId === item.lotId)))) {
      setError("Seleccioná una tarea del lote y cliente de esta factura.");
      return;
    }
    setSaving(true);
    try {
      await apiPost("/invoices", {
        clientId, number: number.trim(), issueDate,
        ...(dueDate ? { dueDate } : {}), ...(notes.trim() ? { notes: notes.trim() } : {}),
        items: items.map((item) => ({
          description: item.description.trim(), quantity: Number(item.quantity), unitPrice: Number(item.unitPrice),
          ...(item.taskId.trim() ? { taskId: item.taskId.trim() } : {}),
        })),
      });
      onCreated();
    } catch (failure) {
      setError(describeError(failure));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={saving ? () => undefined : onClose} title="Nueva factura" subtitle="Facturá servicios a un cliente de esta firma." widthClass="max-w-2xl">
      <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4">
        {error && <Alert tone="error" onDismiss={() => setError(null)}>{error}</Alert>}
        {catalogError && <Alert tone="error" title="No se pudieron cargar los lotes y tareas">{catalogError}</Alert>}
        <SelectField label="Cliente" required value={clientId} onChange={(event) => { setClientId(event.target.value); setItems((current) => current.map((item) => ({ ...item, lotId: "", taskId: "" }))); }}
          placeholder="Seleccioná un cliente" options={clients.map((client) => ({ value: client.id, label: client.name }))} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Número" required value={number} onChange={(event) => setNumber(event.target.value)} />
          <TextField label="Fecha de emisión" type="date" required value={issueDate} onChange={(event) => setIssueDate(event.target.value)} />
          <TextField label="Vencimiento (opcional)" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        </div>
        <TextareaField label="Notas (opcional)" value={notes} onChange={(event) => setNotes(event.target.value)} />
        <div className="flex items-center justify-between gap-3 border-t border-agro-border pt-4">
          <h4 className="text-sm font-semibold text-ink">Conceptos</h4>
          <Button variant="secondary" onClick={() => { setItems((current) => [...current, newItem(nextKey)]); setNextKey((key) => key + 1); }}>Agregar concepto</Button>
        </div>
        {items.map((item, index) => (
          <div key={item.key} className="space-y-3 rounded-lg border border-agro-border bg-base-subtle/40 p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">Concepto {index + 1}</span>
              <Button variant="ghost" onClick={() => setItems((current) => current.filter((entry) => entry.key !== item.key))}>Quitar</Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField label="Lote (opcional)" value={item.lotId} disabled={!clientId || !clientLots.length || catalogLoading || !!catalogError}
                onChange={(event) => updateItem(item.key, { lotId: event.target.value, taskId: "" })}
                options={[{ value: "", label: catalogLoading ? "Cargando lotes…" : catalogError ? "Lotes no disponibles" : !clientId ? "Seleccioná un cliente" : !clientLots.length ? "Sin lotes" : "Sin lote" },
                  ...clientLots.map((lot) => ({ value: lot.id, label: `${farmNames.get(lot.farmId)} · ${lot.name}` }))]} />
              <SelectField label="Tarea (opcional)" value={item.taskId}
                disabled={!item.lotId || !catalog?.tasks.some((task) => task.lotId === item.lotId) || catalogLoading || !!catalogError}
                onChange={(event) => updateItem(item.key, { taskId: event.target.value })}
                options={[{ value: "", label: catalogLoading ? "Cargando tareas…" : catalogError ? "Tareas no disponibles" : !item.lotId ? "Seleccioná un lote" : !catalog?.tasks.some((task) => task.lotId === item.lotId) ? "Sin tareas en este lote" : "Sin tarea" },
                  ...(catalog?.tasks.filter((task) => task.lotId === item.lotId).map((task) => ({ value: task.id, label: laborNames.get(task.laborTypeId) ?? "Labor no disponible" })) ?? [])]} />
            </div>
            <TextField label="Descripción" required value={item.description} onChange={(event) => updateItem(item.key, { description: event.target.value })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Cantidad" type="number" min="0.01" step="any" required value={item.quantity} onChange={(event) => updateItem(item.key, { quantity: event.target.value })} />
              <TextField label="Precio unitario" type="number" min="0.01" step="any" required value={item.unitPrice} onChange={(event) => updateItem(item.key, { unitPrice: event.target.value })} />
            </div>
          </div>
        ))}
        <div className="flex justify-end gap-2 border-t border-agro-border pt-4">
          <Button variant="secondary" disabled={saving} onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={saving}>{saving ? "Guardando…" : "Crear factura"}</Button>
        </div>
      </form>
    </Modal>
  );
}

type PaymentOption = { id: string; clientId: string; kind: "FACTURADO" | "INFORMAL"; method: string; amount: number; date: string };

const AMOUNT_AND_DATE = { amount: (value: number) => amountFormatter.format(value), date: formatDate };

function PaymentSelector({ value, onChange, payments, clients, loading, error }: { value: string; onChange: (value: string) => void; payments: PaymentOption[]; clients: ClientDTO[]; loading: boolean; error: string | null }) {
  return <>
    {error && <Alert tone="error" title="No se pudieron cargar los cobros">{error}</Alert>}
    <SelectField label="Cobro vinculado (opcional)" value={value} onChange={(event) => onChange(event.target.value)} disabled={loading || !!error}
      options={[{ value: "", label: loading ? "Cargando cobros…" : "Sin cobro vinculado" }, ...payments.map((payment) => ({ value: payment.id, label: paymentOptionLabel(payment, clients, AMOUNT_AND_DATE) }))]} />
  </>;
}

function usePaymentOptions(describeError: FormCallbacks["describeError"], method: "CHEQUE" | "ECHEQ") {
  const [payments, setPayments] = useState<PaymentOption[]>([]);
  const [clients, setClients] = useState<ClientDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    // Both instrument types can consume a collection; fetch both firma-scoped lists.
    // The clients only name each collection: without them the options still load.
    Promise.all([apiGet<PaymentOption[]>("/payments"), apiGet<{ paymentId: string | null }[]>("/cheques"), apiGet<{ paymentId: string | null }[]>("/echeqs"), listClients().catch((): ClientDTO[] => [])])
      .then(([items, cheques, echeqs, clientRows]) => {
        const taken = new Set([...cheques, ...echeqs].map((item) => item.paymentId).filter((id): id is string => !!id));
        if (alive) { setPayments(items.filter((item) => item.method === method && !taken.has(item.id))); setClients(clientRows); }
      })
      .catch((failure: unknown) => { if (alive) setError(describeError(failure)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [describeError, method]);
  return { payments, clients, loading, error };
}

function useInstrumentInvoices(describeError: FormCallbacks["describeError"]) {
  const [invoices, setInvoices] = useState<PaymentInvoice[]>([]);
  const [payments, setPayments] = useState<ImputedPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    Promise.all([apiGet<PaymentInvoice[]>("/invoices"), apiGet<ImputedPayment[]>("/payments")])
      .then(([invoiceRows, paymentRows]) => { if (alive) { setInvoices(invoiceRows); setPayments(paymentRows); } })
      .catch((failure: unknown) => { if (alive) setError(describeError(failure)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [describeError]);
  return { invoices, payments, loading, error };
}

function InstrumentInvoiceSelector({ value, onChange, options, clients }: { value: string; onChange: (id: string) => void; options: ReturnType<typeof useInstrumentInvoices>; clients: ClientDTO[] }) {
  return <>
    {options.error && <Alert tone="error" title="No se pudieron cargar las facturas">{options.error}</Alert>}
    <SelectField label="Factura de destino (opcional)" value={value} onChange={(event) => onChange(event.target.value)} disabled={options.loading || !!options.error}
      options={[{ value: "", label: options.loading ? "Cargando facturas…" : "Sin factura de destino" },
        ...options.invoices.filter((invoice) => invoice.status === "EMITIDA" && remainingBalance(invoice, options.payments) > 0)
          .map((invoice) => ({ value: invoice.id, label: invoiceOptionLabel(invoice, clients) }))]} />
  </>;
}

type PaymentKind = "FACTURADO" | "INFORMAL";
type PaymentMethod = "EFECTIVO" | "TRANSFERENCIA" | "CHEQUE" | "ECHEQ";
type PaymentInvoice = { id: string; number: string; clientId: string; totalAmount: number; status: "EMITIDA" | "COBRADA" | "ANULADA" };
type EditablePayment = { id: string; clientId: string; kind: PaymentKind; method: PaymentMethod; amount: number; date: string; invoiceId: string | null; notes: string | null };
type ImputedPayment = { id: string; invoiceId: string | null; amount: number };

function remainingBalance(invoice: PaymentInvoice, payments: ImputedPayment[]) {
  const paid = payments.filter((payment) => payment.invoiceId === invoice.id).reduce((sum, payment) => sum + payment.amount, 0);
  return Math.max(0, Math.round((invoice.totalAmount - paid) * 100) / 100);
}

async function photoDataUrl(file: File): Promise<string> {
  if (file.size > 6 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Seleccioná una imagen PNG, JPEG o WebP de hasta 6 MB.");
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function photoError(error: unknown, describeError: FormCallbacks["describeError"]) {
  return error instanceof Error && error.message.startsWith("Seleccioná") ? error.message : describeError(error);
}

export type FixedChequeCollection = { clientId: string; invoiceId: string; amount: number; date: string; method: "CHEQUE" | "ECHEQ" };
export function CreatePaymentForm({ clients, invoices, payments = [], edit, onClose, onCreated, describeError, fixed }: Omit<FormCallbacks, "onCreated"> & { onCreated: (payment: { id: string }) => void; clients: ClientDTO[]; invoices: PaymentInvoice[]; payments?: ImputedPayment[]; edit?: EditablePayment; fixed?: FixedChequeCollection }) {
  const [clientId, setClientId] = useState(edit?.clientId ?? fixed?.clientId ?? "");
  const [kind, setKind] = useState<PaymentKind | "">(edit?.kind ?? (fixed ? "FACTURADO" : ""));
  const [method, setMethod] = useState<PaymentMethod | "">(edit?.method ?? (fixed ? fixed.method : ""));
  const [amount, setAmount] = useState(edit ? String(edit.amount) : fixed ? String(fixed.amount) : "");
  const [date, setDate] = useState(() => edit?.date.slice(0, 10) ?? fixed?.date.slice(0, 10) ?? new Date().toISOString().slice(0, 10));
  const [invoiceId, setInvoiceId] = useState(edit?.invoiceId ?? fixed?.invoiceId ?? "");
  const [notes, setNotes] = useState(edit?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const selectInvoice = (id: string) => {
    setInvoiceId(id);
    const invoice = invoices.find((item) => item.id === id && item.clientId === clientId && item.status !== "ANULADA");
    if (invoice) {
      const paid = payments.filter((payment) => payment.invoiceId === id && payment.id !== edit?.id)
        .reduce((sum, payment) => sum + payment.amount, 0);
      setAmount(String(Math.max(0, Math.round((invoice.totalAmount - paid) * 100) / 100)));
    }
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setError(null);
    if (!clientId || !clients.some((client) => client.id === clientId)) {
      setError("Seleccioná un cliente.");
      return;
    }
    if (fixed && (!invoices.some((invoice) => invoice.id === fixed.invoiceId && invoice.clientId === fixed.clientId && invoice.status !== "ANULADA") ||
      clientId !== fixed.clientId || invoiceId !== fixed.invoiceId || amount !== String(fixed.amount))) {
      setError("No se puede registrar el cobro: los datos del instrumento y su factura no coinciden.");
      return;
    }
    if (!kind || !method || !date || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      setError("Indicá el tipo, medio, importe mayor a cero y fecha del cobro.");
      return;
    }
    if (kind === "FACTURADO" && !invoiceId.trim()) {
      setError("Un cobro facturado requiere una factura.");
      return;
    }
    setSaving(true);
    try {
      const payment = edit
        ? await updatePayment<{ id: string }>(edit.id, { method, amount: Number(amount), date, notes: notes.trim() || null,
          ...(kind === "FACTURADO" ? { invoiceId: invoiceId.trim() } : {}) })
        : await apiPost<{ id: string }>("/payments", {
          clientId, kind, method, amount: Number(amount), date,
          ...(kind === "FACTURADO" ? { invoiceId: invoiceId.trim() } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        });
      onCreated(payment);
    } catch (failure) {
      setError(describeError(failure));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={saving ? () => undefined : onClose} title={edit ? "Editar cobro" : fixed ? `Confirmar cobro del ${fixed.method === "ECHEQ" ? "eCheq" : "cheque"}` : "Nuevo cobro"} subtitle={edit ? "Corregí el ingreso registrado; cliente y tipo no cambian." : fixed ? "El cliente, la factura y el importe están fijados por el instrumento." : "Registrá un ingreso de esta firma."}>
      <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4">
        {error && <Alert tone="error" onDismiss={() => setError(null)}>{error}</Alert>}
        {fixed ? <div className="space-y-2 text-sm text-ink">
          <p>Cliente: {clients.find((client) => client.id === fixed.clientId)?.name}</p>
          <p>Factura: {invoices.find((invoice) => invoice.id === fixed.invoiceId)?.number}</p>
          <p>Importe: {fixed.amount} ARS</p>
          <p>Medio: {fixed.method === "ECHEQ" ? "eCheq" : "Cheque"} · Fecha: {date}</p>
        </div> : <SelectField label="Cliente" required disabled={!!edit} value={clientId} onChange={(event) => { setClientId(event.target.value); setInvoiceId(""); }}
          placeholder="Seleccioná un cliente" options={clients.map((client) => ({ value: client.id, label: client.name }))} />}
        {!fixed && <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Tipo" required disabled={!!edit} value={kind} onChange={(event) => { setKind(event.target.value as PaymentKind); setInvoiceId(""); }}
            placeholder="Seleccioná un tipo" options={[{ value: "FACTURADO", label: "Facturado" }, { value: "INFORMAL", label: "Informal" }]} />
          <SelectField label="Medio" required value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}
            placeholder="Seleccioná un medio" options={[{ value: "EFECTIVO", label: "Efectivo" }, { value: "TRANSFERENCIA", label: "Transferencia" }, { value: "CHEQUE", label: "Cheque" }, { value: "ECHEQ", label: "eCheq" }]} />
          <TextField label="Importe (ARS)" type="number" min="0.01" step="any" required value={amount} onChange={(event) => setAmount(event.target.value)} />
          <TextField label="Fecha" type="date" required value={date} onChange={(event) => setDate(event.target.value)} />
        </div>}
        {!fixed && kind === "FACTURADO" && <>
          <SelectField label="Factura" required value={invoiceId} onChange={(event) => selectInvoice(event.target.value)}
            placeholder="Seleccioná una factura" options={invoices.filter((invoice) => invoice.clientId === clientId && invoice.status !== "ANULADA").map((invoice) => ({ value: invoice.id, label: invoice.number }))} />
        </>}
        {!fixed && <TextareaField label="Notas (opcional)" value={notes} onChange={(event) => setNotes(event.target.value)} />}
        <div className="flex justify-end gap-2 border-t border-agro-border pt-4">
          <Button variant="secondary" disabled={saving} onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={saving}>{saving ? "Guardando…" : edit ? "Guardar cambios" : fixed ? "Confirmar cobro" : "Registrar cobro"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function CreateEcheqForm({ onClose, onCreated, describeError }: FormCallbacks) {
  const paymentOptions = usePaymentOptions(describeError, "ECHEQ");
  const invoiceOptions = useInstrumentInvoices(describeError);
  const [invoiceId, setInvoiceId] = useState("");
  const [paymentId, setPaymentId] = useState("");
  const [code, setCode] = useState("");
  const [issuer, setIssuer] = useState("");
  const [amount, setAmount] = useState("");
  const [direction, setDirection] = useState<"RECIBIDO" | "EMITIDO" | "">("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || createdId) return;
    setError(null);
    if (!code.trim() || !issuer.trim() || !direction || !dueDate || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      setError("Indicá el código, emisor, importe mayor a cero, tipo y vencimiento del eCheq.");
      return;
    }
    setSaving(true);
    try {
      const created = await apiPost<{ id: string }>("/echeqs", {
        code: code.trim(), issuer: issuer.trim(), amount: Number(amount), direction, dueDate,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(direction === "RECIBIDO" && paymentId ? { paymentId } : {}),
        ...(invoiceId ? { invoiceId } : {}),
      });
      setCreatedId(created.id);
      if (receipt) {
        try { await uploadEcheqPhoto(created.id, await photoDataUrl(receipt)); }
        catch (failure) { setError(`eCheq ${created.id} creado, pero falló el comprobante: ${photoError(failure, describeError)}. Podés cargarlo desde Ver detalle.`); return; }
      }
      onCreated();
    } catch (failure) {
      setError(describeError(failure));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={saving ? () => undefined : onClose} title="Nuevo eCheq" subtitle="Registrá un cheque electrónico de esta firma.">
      <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4">
        {error && <Alert tone="error" onDismiss={() => setError(null)}>{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Código" required value={code} onChange={(event) => setCode(event.target.value)} />
          <TextField label="Emisor" required value={issuer} onChange={(event) => setIssuer(event.target.value)} />
          <TextField label="Importe" type="number" min="0.01" step="any" required value={amount} onChange={(event) => setAmount(event.target.value)} />
          <SelectField label="Tipo" required value={direction} onChange={(event) => { setDirection(event.target.value as "RECIBIDO" | "EMITIDO"); setPaymentId(""); }} placeholder="Seleccioná un tipo" options={[{ value: "RECIBIDO", label: "Recibido" }, { value: "EMITIDO", label: "Emitido" }]} />
          <TextField label="Vencimiento" type="date" required value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        </div>
        <InstrumentInvoiceSelector value={invoiceId} options={invoiceOptions} clients={paymentOptions.clients}
          onChange={(id) => { setInvoiceId(id); if (id) setPaymentId(""); else setAmount(""); const invoice = invoiceOptions.invoices.find((item) => item.id === id);
            if (invoice) { const paid = invoiceOptions.payments.filter((payment) => payment.invoiceId === id).reduce((sum, payment) => sum + payment.amount, 0);
              setAmount(String(Math.max(0, Math.round((invoice.totalAmount - paid) * 100) / 100))); } }} />
        {direction === "RECIBIDO" && <PaymentSelector value={paymentId} onChange={(id) => { setPaymentId(id); if (id) setInvoiceId(""); setAmount(id ? String(paymentOptions.payments.find((payment) => payment.id === id)?.amount ?? "") : ""); }} {...paymentOptions} />}
        {direction === "EMITIDO" && <p className="text-sm text-ink-soft">Un eCheq emitido es dinero que sale y no puede vincularse a un cobro.</p>}
        <TextareaField label="Notas (opcional)" value={notes} onChange={(event) => setNotes(event.target.value)} />
        <FilePicker label="Comprobante (opcional)" accept="image/png,image/jpeg,image/webp" allowedTypes="PNG, JPEG o WebP"
          capture="environment" disabled={saving || !!createdId} onChange={(event) => setReceipt(event.target.files?.[0] ?? null)} />
        <div className="flex justify-end gap-2 border-t border-agro-border pt-4">
          <Button variant="secondary" disabled={saving} onClick={onClose}>{createdId ? "Cerrar" : "Cancelar"}</Button>
          {!createdId && <Button type="submit" disabled={saving}>{saving ? "Guardando…" : "Crear eCheq"}</Button>}
        </div>
      </form>
    </Modal>
  );
}

export function CreateChequeForm({ onClose, onCreated, describeError }: FormCallbacks) {
  const paymentOptions = usePaymentOptions(describeError, "CHEQUE");
  const invoiceOptions = useInstrumentInvoices(describeError);
  const [invoiceId, setInvoiceId] = useState("");
  const [paymentId, setPaymentId] = useState("");
  const [number, setNumber] = useState("");
  const [issuer, setIssuer] = useState("");
  const [bank, setBank] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || createdId) return;
    setError(null);
    setSaving(true);
    try {
      const created = await apiPost<{ id: string }>("/cheques", {
        number: number.trim(), issuer: issuer.trim(), dueDate, amount: Number(amount),
        ...(bank.trim() ? { bank: bank.trim() } : {}), ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(paymentId ? { paymentId } : {}), ...(invoiceId ? { invoiceId } : {}),
      });
      setCreatedId(created.id);
      const failures: string[] = [];
      for (const [slot, file, label] of [["front", front, "frente"], ["back", back, "dorso"]] as const) {
        if (!file) continue;
        try { await uploadChequePhoto(created.id, slot, await photoDataUrl(file)); }
        catch (failure) { failures.push(`${label}: ${photoError(failure, describeError)}`); }
      }
      if (failures.length) {
        setError(`Cheque ${created.id} creado, pero falló la foto ${failures.join("; ")}. Podés cargarla desde Ver detalle.`);
        return;
      }
      onCreated();
    } catch (failure) {
      setError(describeError(failure));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={saving ? () => undefined : onClose} title="Nuevo cheque" subtitle="Registrá un cheque físico de esta firma.">
      <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4">
        {error && <Alert tone="error" onDismiss={() => setError(null)}>{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Número" required value={number} onChange={(event) => setNumber(event.target.value)} />
          <TextField label="Emisor" required value={issuer} onChange={(event) => setIssuer(event.target.value)} />
          <TextField label="Banco (opcional)" value={bank} onChange={(event) => setBank(event.target.value)} />
          <TextField label="Importe" type="number" min="0.01" step="any" required value={amount} onChange={(event) => setAmount(event.target.value)} />
          <TextField label="Vencimiento" type="date" required value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        </div>
        <InstrumentInvoiceSelector value={invoiceId} options={invoiceOptions} clients={paymentOptions.clients}
          onChange={(id) => { setInvoiceId(id); if (id) setPaymentId(""); else setAmount(""); const invoice = invoiceOptions.invoices.find((item) => item.id === id);
            if (invoice) { const paid = invoiceOptions.payments.filter((payment) => payment.invoiceId === id).reduce((sum, payment) => sum + payment.amount, 0);
              setAmount(String(Math.max(0, Math.round((invoice.totalAmount - paid) * 100) / 100))); } }} />
        <PaymentSelector value={paymentId} onChange={(id) => { setPaymentId(id); if (id) setInvoiceId(""); setAmount(id ? String(paymentOptions.payments.find((payment) => payment.id === id)?.amount ?? "") : ""); }} {...paymentOptions} />
        <TextareaField label="Notas (opcional)" value={notes} onChange={(event) => setNotes(event.target.value)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FilePicker label="Frente (opcional)" accept="image/png,image/jpeg,image/webp" allowedTypes="PNG, JPEG o WebP"
            capture="environment" disabled={saving || !!createdId} onChange={(event) => setFront(event.target.files?.[0] ?? null)} />
          <FilePicker label="Dorso (opcional)" accept="image/png,image/jpeg,image/webp" allowedTypes="PNG, JPEG o WebP"
            capture="environment" disabled={saving || !!createdId} onChange={(event) => setBack(event.target.files?.[0] ?? null)} />
        </div>
        <div className="flex justify-end gap-2 border-t border-agro-border pt-4">
          <Button variant="secondary" disabled={saving} onClick={onClose}>{createdId ? "Cerrar" : "Cancelar"}</Button>
          {!createdId && <Button type="submit" disabled={saving}>{saving ? "Guardando…" : "Crear cheque"}</Button>}
        </div>
      </form>
    </Modal>
  );
}
