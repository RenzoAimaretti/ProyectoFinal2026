import {
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
} from '../../domain/errors';
import {
  EcheqOutgoingPaymentReaderPort,
  EcheqRepositoryPort,
} from '../echeq.ports';
import { EcheqRecord } from '../echeq.types';
import { requiredString } from '../echeq.validation';

export class SetEcheqOutgoingPaymentUseCase {
  constructor(
    private readonly repository: EcheqRepositoryPort,
    private readonly payments: EcheqOutgoingPaymentReaderPort,
  ) {}
  async execute(
    companyId: string,
    id: string,
    outgoingPaymentId: unknown,
  ): Promise<EcheqRecord> {
    const company = requiredString(companyId, 'companyId');
    const echeqId = requiredString(id, 'id');
    const echeq = await this.repository.findByIdForCompany(echeqId, company);
    if (!echeq) throw new EntityNotFoundError('Echeq not found');
    if (outgoingPaymentId === undefined)
      throw new InvalidInputError('outgoingPaymentId is required (or null)');
    const nextId =
      outgoingPaymentId === null
        ? null
        : requiredString(outgoingPaymentId, 'outgoingPaymentId');
    if (nextId) {
      const method = await this.payments.findMethodForCompany(nextId, company);
      if (!method) throw new EntityNotFoundError('Outgoing payment not found');
      if (echeq.direction !== 'EMITIDO')
        throw new InvalidRelationError(
          'A received eCheq cannot link to an outgoing payment',
        );
      if (method !== 'ECHEQ')
        throw new InvalidRelationError(
          'Outgoing payment must use ECHEQ method',
        );
    }
    const updated = await this.repository.setOutgoingPayment(
      echeqId,
      company,
      nextId,
    );
    if (!updated) throw new EntityNotFoundError('Echeq not found');
    return updated;
  }
}
