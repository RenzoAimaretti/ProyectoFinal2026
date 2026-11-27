import { EntityNotFoundError } from '../../domain/errors';
import { EcheqRepositoryPort } from '../echeq.ports';
import { StatusChange } from '../echeq.types';
import { requiredString } from '../echeq.validation';

export class ListEcheqHistoryUseCase {
  constructor(private readonly repository: EcheqRepositoryPort) {}

  async execute(id: string, companyId: string): Promise<StatusChange[]> {
    const echeqId = requiredString(id, 'id');
    const company = requiredString(companyId, 'companyId');
    if (!(await this.repository.findByIdForCompany(echeqId, company)))
      throw new EntityNotFoundError('Echeq not found');
    return this.repository.history(echeqId, company);
  }
}
