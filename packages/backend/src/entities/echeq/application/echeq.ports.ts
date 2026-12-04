import { EcheqStatus } from '../domain/echeq.rules';
import { CreateEcheqData, EcheqRecord, StatusChange } from './echeq.types';

export const ECHEQ_REPOSITORY = Symbol('ECHEQ_REPOSITORY');
export const ECHEQ_CLOCK = Symbol('ECHEQ_CLOCK');
export const ECHEQ_PAYMENT_READER = Symbol('ECHEQ_PAYMENT_READER');
export const ECHEQ_OUTGOING_PAYMENT_READER = Symbol(
  'ECHEQ_OUTGOING_PAYMENT_READER',
);

export interface EcheqOutgoingPaymentReaderPort {
  findMethodForCompany(id: string, companyId: string): Promise<string | null>;
}

export interface EcheqPaymentReaderPort {
  findMethodForCompany(id: string, companyId: string): Promise<string | null>;
}

export interface EcheqClockPort {
  now(): Date;
}

export interface EcheqRepositoryPort {
  create(data: CreateEcheqData): Promise<EcheqRecord>;
  findInvoiceForCompany(
    id: string,
    companyId: string,
  ): Promise<{ clientId: string; status: string } | null>;
  findPaymentClientForCompany(
    id: string,
    companyId: string,
  ): Promise<string | null>;
  findByIdForCompany(
    id: string,
    companyId: string,
  ): Promise<EcheqRecord | null>;
  findAllByCompany(
    companyId: string,
    status?: EcheqStatus,
  ): Promise<EcheqRecord[]>;
  changeStatus(
    id: string,
    companyId: string,
    from: EcheqStatus,
    to: EcheqStatus,
    settlementDate: Date | null,
    notes: string | null | undefined,
    actorId: string,
    reason?: string | null,
  ): Promise<EcheqRecord | null>;
  setPayment(
    id: string,
    companyId: string,
    paymentId: string | null,
  ): Promise<EcheqRecord | null>;
  setOutgoingPayment(
    id: string,
    companyId: string,
    outgoingPaymentId: string | null,
  ): Promise<EcheqRecord | null>;
  history(id: string, companyId: string): Promise<StatusChange[]>;
  attachPhotoIfAbsent(
    id: string,
    companyId: string,
    key: string,
    mimeType: string,
  ): Promise<boolean>;
  findPhotoForCompany(
    id: string,
    companyId: string,
  ): Promise<{ key: string; mimeType: string } | null>;
}

export const ECHEQ_PHOTO_STORAGE = Symbol('ECHEQ_PHOTO_STORAGE');
export interface EcheqPhotoStoragePort {
  write(bytes: Buffer): Promise<string>;
  read(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}
