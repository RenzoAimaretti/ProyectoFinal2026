import {
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
} from '../../domain/errors';
import {
  PaymentInvoiceReaderPort,
  PaymentRepositoryPort,
  PaymentTenantReaderPort,
} from '../payment.ports';
import {
  PaymentRecord,
  UpdatePaymentData,
  UpdatePaymentInput,
} from '../payment.types';
import {
  paymentMethod,
  positiveAmount,
  requiredDate,
  requiredString,
} from '../payment.validation';

export class UpdatePaymentUseCase {
  constructor(
    private readonly repository: PaymentRepositoryPort,
    private readonly invoices: PaymentInvoiceReaderPort,
    private readonly tenants: PaymentTenantReaderPort,
  ) {}

  async execute(
    id: string,
    companyId: string,
    tenantId: string,
    actorId: string,
    input: UpdatePaymentInput,
  ): Promise<PaymentRecord> {
    const company = requiredString(companyId, 'companyId');
    const paymentId = requiredString(id, 'id');
    const tenant = requiredString(tenantId, 'tenantId');
    const actor = requiredString(actorId, 'actorId');
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      Object.keys(input).some(
        (key) =>
          !['invoiceId', 'method', 'amount', 'date', 'notes'].includes(key),
      )
    )
      throw new InvalidInputError(
        'Only amount, date, method, notes and invoiceId can be corrected',
      );
    const payment = await this.repository.findByIdForCompany(
      paymentId,
      company,
    );
    if (!payment) throw new EntityNotFoundError('Payment not found');
    if (
      (await this.tenants.findCompanyTenantId(company)) !== tenant ||
      (await this.tenants.findClientTenantId(payment.clientId)) !== tenant
    )
      throw new InvalidRelationError(
        'Company and client must belong to the caller tenant',
      );

    const data: UpdatePaymentData = {};
    if (input.amount !== undefined) data.amount = positiveAmount(input.amount);
    if (input.date !== undefined) data.date = requiredDate(input.date);
    if (input.method !== undefined) data.method = paymentMethod(input.method);
    if (input.notes !== undefined) {
      if (input.notes !== null && typeof input.notes !== 'string')
        throw new InvalidInputError('notes must be a string or null');
      data.notes = input.notes;
    }
    if (input.invoiceId !== undefined)
      data.invoiceId =
        input.invoiceId === null
          ? null
          : requiredString(input.invoiceId, 'invoiceId');
    const invoiceId =
      data.invoiceId === undefined ? payment.invoiceId : data.invoiceId;
    if (payment.kind === 'FACTURADO' && !invoiceId)
      throw new InvalidInputError('FACTURADO requires invoiceId');
    if (payment.kind === 'INFORMAL' && invoiceId)
      throw new InvalidInputError('INFORMAL cannot reference an invoice');
    if (invoiceId) {
      const invoice = await this.invoices.findForCompany(invoiceId, company);
      if (!invoice) throw new EntityNotFoundError('Invoice not found');
      if (invoice.status === 'ANULADA')
        throw new InvalidInputError('Cannot pay an annulled invoice');
      if (invoice.clientId !== payment.clientId)
        throw new InvalidRelationError(
          'Invoice must belong to the payment client',
        );
    }
    return this.repository.updateAndSettle(paymentId, company, actor, data);
  }
}
