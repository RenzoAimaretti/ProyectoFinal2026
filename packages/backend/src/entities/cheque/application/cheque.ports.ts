import { ChequeStatus } from '../domain/cheque-status';
import { ChequeRecord, CreateChequeData, StatusChange } from './cheque.types';

export const CHEQUE_REPOSITORY = Symbol('CHEQUE_REPOSITORY');
export const CHEQUE_PAYMENT_READER = Symbol('CHEQUE_PAYMENT_READER');

export interface ChequePaymentReaderPort {
  findMethodForCompany(id: string, companyId: string): Promise<string | null>;
}

export interface ChequeRepositoryPort {
  create(data: CreateChequeData): Promise<ChequeRecord>;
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
  ): Promise<ChequeRecord | null>;
  findAllByCompany(
    companyId: string,
    status?: ChequeStatus,
  ): Promise<ChequeRecord[]>;
  changeStatus(
    id: string,
    companyId: string,
    from: ChequeStatus,
    to: ChequeStatus,
    actorId: string,
    reason?: string,
  ): Promise<ChequeRecord | null>;
  setPayment(
    id: string,
    companyId: string,
    paymentId: string | null,
  ): Promise<ChequeRecord | null>;
  history(id: string, companyId: string): Promise<StatusChange[]>;
  attachPhotoIfAbsent(
    id: string,
    companyId: string,
    slot: 'front' | 'back',
    key: string,
    mimeType: string,
  ): Promise<boolean>;
  findPhotoForCompany(
    id: string,
    companyId: string,
    slot: 'front' | 'back',
  ): Promise<{ key: string; mimeType: string } | null>;
}

export const CHEQUE_PHOTO_STORAGE = Symbol('CHEQUE_PHOTO_STORAGE');
export interface ChequePhotoStoragePort {
  write(bytes: Buffer): Promise<string>;
  read(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}
