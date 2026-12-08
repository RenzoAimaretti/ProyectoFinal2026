/**
 * Texts that describe what a cheque or eCheq is linked to: its collection, its
 * destination invoice and its outgoing payment. They name clients and suppliers
 * and never show a raw id. The formatters come from the caller, so this file
 * has no runtime imports and is loaded directly by `node --test`.
 */

export type NamedItem = { id: string; name: string };

export type AmountAndDate = {
  amount: (value: number) => string;
  date: (value: string) => string;
};

type LinkedPayment = {
  clientId: string;
  kind: "FACTURADO" | "INFORMAL";
  method: string;
  amount: number;
  date: string;
};

type LinkedOutgoing = { amount: number; date: string; method: string };

const UNKNOWN_CLIENT = "Cliente no disponible";
const UNKNOWN_SUPPLIER = "Proveedor no disponible";
const KIND_LABELS: Record<LinkedPayment["kind"], string> = {
  FACTURADO: "Facturado",
  INFORMAL: "Informal",
};

function clientName(clients: readonly NamedItem[], clientId: string): string {
  return clients.find((client) => client.id === clientId)?.name ?? UNKNOWN_CLIENT;
}

/** The collection in the instrument drawer: `FACTURADO · CHEQUE · $ 1.000,00 · 05/11/2026 · Cliente`. */
export function linkedPaymentLabel(
  payment: LinkedPayment,
  clients: readonly NamedItem[],
  format: AmountAndDate,
): string {
  return [
    payment.kind,
    payment.method,
    format.amount(payment.amount),
    format.date(payment.date),
    clientName(clients, payment.clientId),
  ].join(" · ");
}

/** An option of the "Cobro vinculado" select: `Facturado · Cliente · $ 1.000,00 · 05/11/2026`. */
export function paymentOptionLabel(
  payment: LinkedPayment,
  clients: readonly NamedItem[],
  format: AmountAndDate,
): string {
  return [
    KIND_LABELS[payment.kind],
    clientName(clients, payment.clientId),
    format.amount(payment.amount),
    format.date(payment.date),
  ].join(" · ");
}

/** An option of the "Factura de destino" select: `0001-00000108 · Cliente`. */
export function invoiceOptionLabel(
  invoice: { number: string; clientId: string },
  clients: readonly NamedItem[],
): string {
  return `${invoice.number} · ${clientName(clients, invoice.clientId)}`;
}

/** The destination invoice by its number; a note, not its id, when it could not be loaded. */
export function destinationInvoiceLabel(
  invoiceId: string | null | undefined,
  invoice: { number: string } | null,
): string {
  if (!invoiceId) return "Sin factura de destino.";
  return invoice ? invoice.number : "No se pudo cargar la factura de destino.";
}

/** The outgoing payment of an issued eCheq: `Proveedor · $ 1.000,00 · 01/10/2026 · ECHEQ`. */
export function outgoingPaymentLabel(
  outgoing: LinkedOutgoing,
  supplierName: string | null,
  format: AmountAndDate,
): string {
  return [
    supplierName ?? UNKNOWN_SUPPLIER,
    format.amount(outgoing.amount),
    format.date(outgoing.date),
    outgoing.method,
  ].join(" · ");
}
