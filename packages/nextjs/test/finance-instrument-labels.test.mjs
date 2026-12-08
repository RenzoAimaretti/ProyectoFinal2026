import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  destinationInvoiceLabel,
  invoiceOptionLabel,
  linkedPaymentLabel,
  outgoingPaymentLabel,
  paymentOptionLabel,
} from '../src/app/dashboard/finanzas/instrument-labels.ts';

const CLIENT_ID = '7d1f2c0e-5b7a-4f3e-9a51-0c2b8e6d4f10';
const PAYMENT_ID = '2b9e4a61-0f3c-4d8e-a7b5-91c6e3d2f084';
const INVOICE_ID = 'c4a8f1e2-6d3b-4e7a-b95c-08f7d1a2e3b6';
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const CLIENTS = [{ id: CLIENT_ID, name: 'Eliggi Producciones' }];
const FORMAT = {
  amount: (value) => `$ ${value.toFixed(2)}`,
  date: (value) => value.slice(0, 10).split('-').reverse().join('/'),
};
const PAYMENT = {
  id: PAYMENT_ID,
  clientId: CLIENT_ID,
  kind: 'FACTURADO',
  method: 'CHEQUE',
  amount: 125000,
  date: '2026-11-05T12:00:00.000Z',
};

test('the linked collection names its client and shows no id', () => {
  const label = linkedPaymentLabel(PAYMENT, CLIENTS, FORMAT);
  assert.equal(label, 'FACTURADO · CHEQUE · $ 125000.00 · 05/11/2026 · Eliggi Producciones');
  assert.doesNotMatch(label, UUID);
});

test('a client the list does not hold reads "Cliente no disponible", never its id', () => {
  const label = linkedPaymentLabel(PAYMENT, [], FORMAT);
  assert.match(label, /Cliente no disponible$/);
  assert.doesNotMatch(label, UUID);
});

test('the payment selector option shows kind, client, formatted amount and date, without the payment id', () => {
  assert.equal(
    paymentOptionLabel(PAYMENT, CLIENTS, FORMAT),
    'Facturado · Eliggi Producciones · $ 125000.00 · 05/11/2026',
  );
  assert.equal(
    paymentOptionLabel({ ...PAYMENT, kind: 'INFORMAL' }, [], FORMAT),
    'Informal · Cliente no disponible · $ 125000.00 · 05/11/2026',
  );
});

test('the destination invoice shows its number only, and no id when it cannot be loaded', () => {
  assert.equal(destinationInvoiceLabel(null, null), 'Sin factura de destino.');
  assert.equal(destinationInvoiceLabel(INVOICE_ID, { id: INVOICE_ID, number: 'A-0001-00000012' }), 'A-0001-00000012');
  const missing = destinationInvoiceLabel(INVOICE_ID, null);
  assert.equal(missing, 'No se pudo cargar la factura de destino.');
  assert.doesNotMatch(missing, UUID);
});

test('the outgoing payment names its supplier and shows no id', () => {
  const outgoing = { id: PAYMENT_ID, supplierId: CLIENT_ID, amount: 5000, date: '2026-10-01', method: 'ECHEQ' };
  assert.equal(
    outgoingPaymentLabel(outgoing, 'Semillas del Oeste', FORMAT),
    'Semillas del Oeste · $ 5000.00 · 01/10/2026 · ECHEQ',
  );
  const unknown = outgoingPaymentLabel(outgoing, null, FORMAT);
  assert.match(unknown, /^Proveedor no disponible · /);
  assert.doesNotMatch(unknown, UUID);
});

test('the destination invoice selector names the client of each invoice, never its id', () => {
  const invoice = { id: INVOICE_ID, number: '0001-00000108', clientId: CLIENT_ID };
  assert.equal(invoiceOptionLabel(invoice, CLIENTS), '0001-00000108 · Eliggi Producciones');
  const unknown = invoiceOptionLabel(invoice, []);
  assert.equal(unknown, '0001-00000108 · Cliente no disponible');
  assert.doesNotMatch(unknown, UUID);
});
