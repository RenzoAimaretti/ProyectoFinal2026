import { isEcheqDirection } from '../../domain/echeq.rules';
import {
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
} from '../../domain/errors';
import { EcheqPaymentReaderPort, EcheqRepositoryPort } from '../echeq.ports';
import { CreateEcheqInput, EcheqRecord } from '../echeq.types';
import {
  positiveAmount,
  requiredDate,
  requiredString,
  validateEcheqPayment,
} from '../echeq.validation';

export class CreateEcheqUseCase {
  constructor(
    private readonly repository: EcheqRepositoryPort,
    private readonly payments: EcheqPaymentReaderPort,
  ) {}

  async execute(
    companyId: string,
    input: CreateEcheqInput,
  ): Promise<EcheqRecord> {
    const company = requiredString(companyId, 'companyId');
    const code = requiredString(input.code, 'code');
    const issuer = requiredString(input.issuer, 'issuer');
    const dueDate = requiredDate(input.dueDate, 'dueDate');
    const amount = positiveAmount(input.amount);
    if (!isEcheqDirection(input.direction))
      throw new InvalidInputError('direction must be a valid eCheq direction');
    if (input.paymentId != null) {
      await validateEcheqPayment(this.payments, input.paymentId, company);
      if (input.direction === 'EMITIDO')
        throw new InvalidRelationError(
          'An issued eCheq cannot link to a collection',
        );
    }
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
    return this.repository.create({
      companyId: company,
      invoiceId,
      paymentId: input.paymentId ?? null,
      code,
      issuer,
      dueDate,
      amount,
      direction: input.direction,
      status: 'PENDIENTE',
      settlementDate: null,
      notes: input.notes ?? null,
    });
  }
}
