"use client";

import { useCallback, useState } from "react";
import { listOutgoingPayments, listSuppliers, deactivateSupplier, type OutgoingPaymentDTO, type SupplierDTO } from "@/api/client";
import { OutgoingPaymentForm, SupplierForm, outgoingMethodLabel } from "@/components/finanzas/outgoing-forms";
import { useAuth } from "@/components/ui/auth";
import { Alert } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/form";
import { Pager, usePagination } from "@/components/ui/pagination";
import { Button, Card, CardHeader, Modal, StatusBadge, TabButton } from "@/components/ui/primitives";
import { type DataTableColumn } from "@/components/ui/table";
import { amountFormatter, describeError, formatDate, SectionContent, useBillingLoad } from "./billing-common";
import { canSeeOutgoingPayments } from "./access";

function SuppliersSection() {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<SupplierDTO | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deactivating, setDeactivating] = useState<SupplierDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => listSuppliers(), []);
  const { state, refresh } = useBillingLoad(load);
  const rows = (state.data ?? []).filter((item) => [item.name, item.cuit, item.phone, item.email].some((value) => value?.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())));
  const pagination = usePagination(rows);
  const confirmDeactivate = async () => {
    if (!deactivating || busy) return;
    setBusy(true); setError(null);
    try { await deactivateSupplier(deactivating.id); setDeactivating(null); refresh(); }
    catch (failure) { setError(describeError(failure)); }
    finally { setBusy(false); }
  };
  const columns: DataTableColumn<SupplierDTO>[] = [
    { key: "name", header: "Proveedor", render: (row) => row.name },
    { key: "cuit", header: "CUIT", render: (row) => row.cuit ?? "—" },
    { key: "phone", header: "Teléfono", render: (row) => row.phone ?? "—" },
    { key: "email", header: "Email", render: (row) => row.email ?? "—" },
    { key: "active", header: "Estado", render: (row) => <StatusBadge status={row.active ? "Activo" : "Inactivo"} map={{ Activo: { label: "Activo", tone: "green" }, Inactivo: { label: "Inactivo", tone: "slate" } }} /> },
    { key: "actions", header: "Acciones", render: (row) => <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => setEditing(row)}>Editar</Button>{row.active && <Button variant="danger" onClick={() => { setError(null); setDeactivating(row); }}>Desactivar</Button>}</div> },
  ];
  return <section aria-label="Proveedores"><Card>
    <CardHeader title="Proveedores" subtitle="Directorio del tenant · las bajas no borran los pagos históricos" action={<Button onClick={() => setFormOpen(true)}>Nuevo proveedor</Button>} />
    <div className="max-w-md px-5 pt-4"><TextField label="Buscar proveedor" type="search" value={search} onChange={(event) => { setSearch(event.target.value); pagination.setPage(1); }} placeholder="Nombre, CUIT, teléfono o email" /></div>
    {error && <div className="px-5 pt-4"><Alert tone="error" onDismiss={() => setError(null)}>{error}</Alert></div>}
    <SectionContent state={state} onRetry={refresh} columns={columns} rows={pagination.rows} emptyTitle={search ? "Sin resultados" : "Sin proveedores"} emptySubtitle={search ? "Probá con otra búsqueda." : "Registrá tu primer proveedor para cargar pagos."} />
    <Pager {...pagination} loading={state.loading} />
    {(formOpen || editing) && <SupplierForm key={editing?.id ?? "new"} edit={editing ?? undefined} onClose={() => { setFormOpen(false); setEditing(null); }} onSaved={() => { setFormOpen(false); setEditing(null); refresh(); }} />}
    {deactivating && <Modal open title="Desactivar proveedor" onClose={busy ? () => undefined : () => setDeactivating(null)}><div className="space-y-4 p-5"><p>¿Desactivar a {deactivating.name}? Sus pagos registrados seguirán disponibles, pero no podrá elegirse para nuevos pagos.</p>{error && <Alert tone="error">{error}</Alert>}<div className="flex justify-end gap-2"><Button variant="secondary" disabled={busy} onClick={() => setDeactivating(null)}>Cancelar</Button><Button variant="danger" disabled={busy} onClick={() => void confirmDeactivate()}>{busy ? "Desactivando…" : "Confirmar baja"}</Button></div></div></Modal>}
  </Card></section>;
}

function PaymentsSection() {
  const [formOpen, setFormOpen] = useState(false);
  const load = useCallback(async () => {
    const [payments, suppliers] = await Promise.all([listOutgoingPayments(), listSuppliers()]);
    return { payments, suppliers };
  }, []);
  const { state, refresh } = useBillingLoad(load);
  const suppliers = state.data?.suppliers ?? [];
  const names = new Map(suppliers.map((item) => [item.id, item.name]));
  const pagination = usePagination([...(state.data?.payments ?? [])].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)));
  const columns: DataTableColumn<OutgoingPaymentDTO>[] = [
    { key: "date", header: "Fecha", render: (row) => formatDate(row.date) },
    { key: "supplier", header: "Proveedor", render: (row) => names.get(row.supplierId) ?? `Proveedor ID ${row.supplierId}` },
    { key: "amount", header: "Importe", align: "right", render: (row) => amountFormatter.format(row.amount) },
    { key: "method", header: "Medio", render: (row) => outgoingMethodLabel(row.method) },
  ];
  return <section aria-label="Pagos salientes"><Card>
    <CardHeader title="Pagos salientes" subtitle="Egresos registrados de esta firma" action={<div className="flex flex-wrap gap-2"><Button onClick={() => setFormOpen(true)} disabled={!suppliers.some((item) => item.active)}>Nuevo pago</Button><Button variant="secondary" onClick={refresh}>Actualizar</Button></div>} />
    {!state.loading && !state.error && !suppliers.some((item) => item.active) && <p className="px-5 pt-4 text-sm text-ink-soft">Creá un proveedor activo en la pestaña Proveedores para registrar pagos.</p>}
    <SectionContent state={state} onRetry={refresh} columns={columns} rows={pagination.rows} emptyTitle="Sin pagos salientes" emptySubtitle="Todavía no hay pagos registrados para esta firma." />
    <Pager {...pagination} loading={state.loading} />
    {formOpen && <OutgoingPaymentForm suppliers={suppliers} onClose={() => setFormOpen(false)} onCreated={() => { setFormOpen(false); refresh(); }} />}
  </Card></section>;
}

export function EgresosTab() {
  const { user, ready } = useAuth();
  const [active, setActive] = useState<"pagos" | "proveedores">("pagos");
  if (!ready) return <p className="text-sm text-ink-soft">Cargando sesión…</p>;
  if (!canSeeOutgoingPayments(user?.role)) return <Alert tone="error">No tenés permisos para consultar los egresos.</Alert>;
  return <div className="space-y-5">
    <div className="-mx-1 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Secciones de egresos"><div className="flex w-max min-w-full gap-1"><TabButton active={active === "pagos"} onClick={() => setActive("pagos")}>Pagos</TabButton><TabButton active={active === "proveedores"} onClick={() => setActive("proveedores")}>Proveedores</TabButton></div></div>
    {active === "pagos" ? <PaymentsSection /> : <SuppliersSection />}
  </div>;
}
