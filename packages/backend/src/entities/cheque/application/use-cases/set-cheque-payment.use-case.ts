import {
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
} from '../../domain/errors';
import { ChequePaymentReaderPort, ChequeRepositoryPort } from '../cheque.ports';
import { ChequeRecord } from '../cheque.types';
import { requiredString, validateChequePayment } from '../cheque.validation';

export class SetChequePaymentUseCase {
  constructor(
    private readonly repository: ChequeRepositoryPort,
    private readonly payments: ChequePaymentReaderPort,
  ) {}

  async execute(
    companyId: string,
    id: string,
    paymentId: unknown,
  ): Promise<ChequeRecord> {
    const company = requiredString(companyId, 'companyId');
    const chequeId = requiredString(id, 'id');
    const cheque = await this.repository.findByIdForCompany(chequeId, company);
    if (!cheque) throw new EntityNotFoundError('Cheque not found');
    if (paymentId === undefined)
      throw new InvalidInputError('paymentId is required (or null)');
    const nextPaymentId =
      paymentId === null ? null : requiredString(paymentId, 'paymentId');
    if (nextPaymentId) {
      await validateChequePayment(this.payments, nextPaymentId, company);
      if (cheque.invoiceId) {
        const invoice = await this.repository.findInvoiceForCompany(
          cheque.invoiceId,
          company,
        );
        if (!invoice) throw new EntityNotFoundError('Invoice not found');
        const clientId = await this.repository.findPaymentClientForCompany(
          nextPaymentId,
          company,
        );
        if (clientId !== invoice.clientId)
          throw new InvalidRelationError(
            'Invoice and collection must have the same client',
          );
      }
    }
    // A link is not a status transition; clearing is allowed even for collected cheques.
    const updated = await this.repository.setPayment(
      chequeId,
      company,
      nextPaymentId,
    );
    if (!updated) throw new EntityNotFoundError('Cheque not found');
    return updated;
  }
}
