import { EcheqDirection, EcheqStatus } from '../domain/echeq.rules';

export type CreateEcheqInput = {
  code: string;
  issuer: string;
  amount: number;
  direction: EcheqDirection;
  dueDate: string;
  notes?: string | null;
  paymentId?: string | null;
  invoiceId?: string | null;
};

export type CreateEcheqData = {
  companyId: string;
  paymentId: string | null;
  invoiceId: string | null;
  code: string;
  issuer: string;
  amount: number;
  direction: EcheqDirection;
  dueDate: Date;
  status: EcheqStatus;
  settlementDate: Date | null;
  notes: string | null;
};

export type StatusChange = {
  id: string;
  companyId: string;
  instrument: string;
  instrumentId: string;
  fromStatus: string;
  toStatus: string;
  reason: string | null;
  changedBy: string;
  changedAt: Date;
};

export type EcheqRecord = CreateEcheqData & {
  id: string;
  outgoingPaymentId?: string | null;
  receiptPhotoKey?: string | null;
  receiptPhotoMime?: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type PendingEcheq = EcheqRecord & { overdue: boolean };
