import { CHEQUE_INITIAL_STATUS } from '../../domain/cheque-status';
import { EntityNotFoundError, InvalidRelationError } from '../../domain/errors';
import { ChequePaymentReaderPort, ChequeRepositoryPort } from '../cheque.ports';
import { CreateChequeInput, ChequeRecord } from '../cheque.types';
import {
  positiveAmount,
  requiredDate,
  requiredString,
  validateChequePayment,
} from '../cheque.validation';

export class CreateChequeUseCase {
  constructor(
    private readonly repository: ChequeRepositoryPort,
    private readonly payments: ChequePaymentReaderPort,
  ) {}

  async execute(
    companyId: string,
    input: CreateChequeInput,
  ): Promise<ChequeRecord> {
    const company = requiredString(companyId, 'companyId');
    const number = requiredString(input.number, 'number');
    const issuer = requiredString(input.issuer, 'issuer');
    const dueDate = requiredDate(input.dueDate, 'dueDate');
    const amount = positiveAmount(input.amount);

    if (input.paymentId != null)
      await validateChequePayment(this.payments, input.paymentId, company);
    const invoiceId =
      input.invoiceId == null
        ? null
        : requiredString(input.invoiceId, 'invoiceId');
    if (invoiceId) {
      const invoice = await this.repository.findInvoiceForCompany(
        invoiceId,
        company,
      );
      if (!invoice) throw new EntityNotFoundError('Invoice not found');
      if (invoice.status === 'ANULADA')
        throw new InvalidRelationError('Annulled invoice cannot be linked');
      if (input.paymentId != null) {
        const clientId = await this.repository.findPaymentClientForCompany(
          input.paymentId,
          company,
        );
        if (clientId !== invoice.clientId)
          throw new InvalidRelationError(
            'Invoice and collection must have the same client',
          );
      }
    }

    return await this.repository.create({
      invoiceId,
      companyId: company,
      number,
      issuer,
      dueDate,
      amount,
      status: CHEQUE_INITIAL_STATUS,
      bank: input.bank == null ? null : requiredString(input.bank, 'bank'),
      notes: input.notes ?? null,
      paymentId: input.paymentId ?? null,
    });
  }
}
