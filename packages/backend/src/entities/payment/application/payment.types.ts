export const PAYMENT_KINDS = ['FACTURADO', 'INFORMAL'] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];
export const PAYMENT_METHODS = [
  'EFECTIVO',
  'TRANSFERENCIA',
  'CHEQUE',
  'ECHEQ',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type CreatePaymentInput = {
  clientId: string;
  invoiceId?: string | null;
  kind: PaymentKind;
  method: PaymentMethod;
  amount: number;
  date: string;
  notes?: string | null;
};

// A correction changes the recorded collection, not its client or kind: changing
// either represents a refund and a new economic fact instead.
export type UpdatePaymentInput = Partial<
  Pick<CreatePaymentInput, 'invoiceId' | 'method' | 'amount' | 'date' | 'notes'>
>;
export type UpdatePaymentData = {
  invoiceId?: string | null;
  method?: PaymentMethod;
  amount?: number;
  date?: Date;
  notes?: string | null;
};

export type CreatePaymentData = {
  companyId: string;
  clientId: string;
  invoiceId: string | null;
  kind: PaymentKind;
  method: PaymentMethod;
  amount: number;
  date: Date;
  notes: string | null;
  usdRate: number | null;
  usdRateDate: Date | null;
};

export type PaymentRecord = CreatePaymentData & {
  id: string;
  createdAt: Date;
  updatedAt: Date;
};

export type InvoiceScope = {
  clientId: string;
  status: 'EMITIDA' | 'COBRADA' | 'ANULADA';
};
