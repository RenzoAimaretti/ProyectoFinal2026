"use client";

import { useState, type FormEvent } from "react";
import {
  createOutgoingPayment, createSupplier, updateSupplier,
  type OutgoingPaymentDTO, type OutgoingPaymentMethod, type SupplierDTO,
} from "@/api/client";
import { Alert } from "@/components/ui/feedback";
import { SelectField, TextareaField, TextField } from "@/components/ui/form";
import { Button, Modal } from "@/components/ui/primitives";
import { amountFormatter, describeError, formatDate } from "@/app/dashboard/finanzas/billing-common";

export function SupplierForm({ edit, onClose, onSaved }: { edit?: SupplierDTO; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(edit?.name ?? "");
  const [cuit, setCuit] = useState(edit?.cuit ?? "");
  const [phone, setPhone] = useState(edit?.phone ?? "");
  const [email, setEmail] = useState(edit?.email ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    if (!name.trim()) { setError("Ingresá el nombre del proveedor."); return; }
    setError(null); setSaving(true);
    try {
      const body = { name: name.trim(), cuit: cuit.trim() || null, phone: phone.trim() || null, email: email.trim() || null };
      if (edit) await updateSupplier(edit.id, body);
      else await createSupplier(body);
      onSaved();
    } catch (failure) { setError(describeError(failure)); }
    finally { setSaving(false); }
  };
  return <Modal open title={edit ? "Editar proveedor" : "Nuevo proveedor"} subtitle="Los proveedores se comparten entre las firmas del tenant." onClose={saving ? () => undefined : onClose}>
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      <TextField label="Nombre" required value={name} onChange={(event) => setName(event.target.value)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="CUIT (opcional)" value={cuit} onChange={(event) => setCuit(event.target.value)} />
        <TextField label="Teléfono (opcional)" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
        <TextField label="Email (opcional)" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
      </div>
      <div className="flex justify-end gap-2 border-t border-agro-border pt-4"><Button variant="secondary" disabled={saving} onClick={onClose}>Cancelar</Button><Button type="submit" disabled={saving}>{saving ? "Guardando…" : edit ? "Guardar cambios" : "Crear proveedor"}</Button></div>
    </form>
  </Modal>;
}

const methods: { value: OutgoingPaymentMethod; label: string }[] = [
  { value: "EFECTIVO", label: "Efectivo" }, { value: "TRANSFERENCIA", label: "Transferencia" },
  { value: "CHEQUE", label: "Cheque" }, { value: "ECHEQ", label: "eCheq" },
];
export const outgoingMethodLabel = (method: OutgoingPaymentMethod) => methods.find((item) => item.value === method)?.label ?? method;

export function OutgoingPaymentForm({ suppliers, fixed, onClose, onCreated }: {
  suppliers: SupplierDTO[];
  fixed?: { date: string; amount: number; echeqCode: string };
  onClose: () => void;
  onCreated: (payment: OutgoingPaymentDTO) => void;
}) {
  const [supplierId, setSupplierId] = useState("");
  const [date, setDate] = useState(() => fixed?.date.slice(0, 10) ?? new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<OutgoingPaymentMethod | "">(fixed ? "ECHEQ" : "");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setError(null);
    if (!suppliers.some((supplier) => supplier.id === supplierId && supplier.active)) { setError("Seleccioná un proveedor activo."); return; }
    if (!date || !method || (!fixed && (!amount || !Number.isFinite(Number(amount)) || Number(amount) <= 0))) {
      setError("Indicá fecha, importe mayor a cero y medio de pago."); return;
    }
    setSaving(true);
    try {
      const payment = await createOutgoingPayment({ supplierId, date, amount: fixed ? fixed.amount : Number(amount), method: fixed ? "ECHEQ" : method, ...(notes.trim() ? { notes: notes.trim() } : {}) });
      onCreated(payment);
    } catch (failure) { setError(describeError(failure)); }
    finally { setSaving(false); }
  };
  return <Modal open title={fixed ? `Confirmar pago del eCheq ${fixed.echeqCode}` : "Nuevo pago saliente"} subtitle={fixed ? "El proveedor se elige aquí; el emisor del eCheq es texto libre. Nada se crea sin confirmar." : "Registrá un pago de esta firma."} onClose={saving ? () => undefined : onClose}>
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      <SelectField label="Proveedor" required value={supplierId} onChange={(event) => setSupplierId(event.target.value)} placeholder="Seleccioná un proveedor" options={suppliers.filter((item) => item.active).map((item) => ({ value: item.id, label: item.name }))} />
      {fixed ? <div className="rounded-lg border border-agro-border bg-base-subtle/40 p-4 text-sm text-ink"><p>Fecha: {formatDate(fixed.date)}</p><p>Importe: {amountFormatter.format(fixed.amount)}</p><p>Medio: eCheq</p></div> : <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Fecha" type="date" required value={date} onChange={(event) => setDate(event.target.value)} />
        <TextField label="Importe (ARS)" type="number" min="0.01" step="any" required value={amount} onChange={(event) => setAmount(event.target.value)} />
        <SelectField label="Medio" required value={method} onChange={(event) => setMethod(event.target.value as OutgoingPaymentMethod)} placeholder="Seleccioná un medio" options={methods} />
      </div>}
      <TextareaField label="Notas (opcional)" value={notes} onChange={(event) => setNotes(event.target.value)} />
      <div className="flex justify-end gap-2 border-t border-agro-border pt-4"><Button variant="secondary" disabled={saving} onClick={onClose}>Cancelar</Button><Button type="submit" disabled={saving || !suppliers.some((item) => item.active)}>{saving ? "Guardando…" : fixed ? "Confirmar y registrar pago" : "Registrar pago"}</Button></div>
    </form>
  </Modal>;
}
