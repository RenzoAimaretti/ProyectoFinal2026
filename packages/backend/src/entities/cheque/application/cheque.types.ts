import { ChequeStatus } from '../domain/cheque-status';

export type CreateChequeInput = {
  number: string;
  issuer: string;
  dueDate: string;
  amount: number;
  bank?: string | null;
  notes?: string | null;
  paymentId?: string | null;
  invoiceId?: string | null;
};

export type CreateChequeData = {
  companyId: string;
  paymentId: string | null;
  invoiceId: string | null;
  number: string;
  issuer: string;
  bank: string | null;
  amount: number;
  dueDate: Date;
  status: ChequeStatus;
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

export type ChequeRecord = CreateChequeData & {
  id: string;
  receivedAt: Date;
  frontPhotoKey?: string | null;
  frontPhotoMime?: string | null;
  backPhotoKey?: string | null;
  backPhotoMime?: string | null;
  createdAt: Date;
  updatedAt: Date;
};
