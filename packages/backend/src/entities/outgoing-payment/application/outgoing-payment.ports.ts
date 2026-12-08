import {
  OutgoingPaymentData,
  OutgoingPaymentFilters,
  OutgoingPaymentRecord,
} from './outgoing-payment.types';
export const OUTGOING_PAYMENT_REPOSITORY = Symbol(
  'OUTGOING_PAYMENT_REPOSITORY',
);
export interface OutgoingPaymentRepositoryPort {
  findCompanyTenantId(companyId: string): Promise<string | null>;
  findSupplierTenantId(supplierId: string): Promise<string | null>;
  create(data: OutgoingPaymentData): Promise<OutgoingPaymentRecord>;
  find(id: string, companyId: string): Promise<OutgoingPaymentRecord | null>;
  list(
    companyId: string,
    filters: OutgoingPaymentFilters,
  ): Promise<OutgoingPaymentRecord[]>;
}
