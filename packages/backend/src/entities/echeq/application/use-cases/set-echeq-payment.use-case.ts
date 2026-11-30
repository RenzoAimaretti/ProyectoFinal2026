import {
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
} from '../../domain/errors';
import { EcheqPaymentReaderPort, EcheqRepositoryPort } from '../echeq.ports';
import { EcheqRecord } from '../echeq.types';
import { requiredString, validateEcheqPayment } from '../echeq.validation';

export class SetEcheqPaymentUseCase {
  constructor(
    private readonly repository: EcheqRepositoryPort,
    private readonly payments: EcheqPaymentReaderPort,
  ) {}

  async execute(
    companyId: string,
    id: string,
    paymentId: unknown,
  ): Promise<EcheqRecord> {
    const company = requiredString(companyId, 'companyId');
    const echeqId = requiredString(id, 'id');
    const echeq = await this.repository.findByIdForCompany(echeqId, company);
    if (!echeq) throw new EntityNotFoundError('Echeq not found');
    if (paymentId === undefined)
      throw new InvalidInputError('paymentId is required (or null)');
    const nextPaymentId =
      paymentId === null ? null : requiredString(paymentId, 'paymentId');
    if (nextPaymentId)
      await validateEcheqPayment(this.payments, nextPaymentId, company);
    if (nextPaymentId && echeq.direction === 'EMITIDO')
      throw new InvalidRelationError(
        'An issued eCheq cannot link to a collection',
      );
    if (nextPaymentId && echeq.invoiceId) {
      const invoice = await this.repository.findInvoiceForCompany(
        echeq.invoiceId,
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
    // A link is not a status transition; clearing is allowed even for settled eCheqs.
    const updated = await this.repository.setPayment(
      echeqId,
      company,
      nextPaymentId,
    );
    if (!updated) throw new EntityNotFoundError('Echeq not found');
    return updated;
  }
}
