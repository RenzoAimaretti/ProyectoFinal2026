export const OUTGOING_PAYMENT_METHODS = [
  'EFECTIVO',
  'TRANSFERENCIA',
  'CHEQUE',
  'ECHEQ',
] as const;
export type OutgoingPaymentMethod = (typeof OUTGOING_PAYMENT_METHODS)[number];
export type CreateOutgoingPaymentInput = {
  supplierId: string;
  date: string;
  amount: number;
  method: OutgoingPaymentMethod;
  notes?: string | null;
};
export type OutgoingPaymentData = {
  companyId: string;
  supplierId: string;
  date: Date;
  amount: number;
  method: OutgoingPaymentMethod;
  notes: string | null;
};
export type OutgoingPaymentRecord = OutgoingPaymentData & {
  id: string;
  createdAt: Date;
  updatedAt: Date;
};
export type OutgoingPaymentFilters = {
  supplierId?: string;
  from?: Date;
  to?: Date;
};
