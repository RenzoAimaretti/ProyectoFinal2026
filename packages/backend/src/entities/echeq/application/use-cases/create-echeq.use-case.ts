import { isEcheqDirection } from '../../domain/echeq.rules';
import { InvalidInputError, InvalidRelationError } from '../../domain/errors';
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
    return this.repository.create({
      companyId: company,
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
