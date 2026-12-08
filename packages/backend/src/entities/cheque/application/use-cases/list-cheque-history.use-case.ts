import { EntityNotFoundError } from '../../domain/errors';
import { ChequeRepositoryPort } from '../cheque.ports';
import { StatusChange } from '../cheque.types';
import { requiredString } from '../cheque.validation';

export class ListChequeHistoryUseCase {
  constructor(private readonly repository: ChequeRepositoryPort) {}

  async execute(id: string, companyId: string): Promise<StatusChange[]> {
    const chequeId = requiredString(id, 'id');
    const company = requiredString(companyId, 'companyId');
    if (!(await this.repository.findByIdForCompany(chequeId, company)))
      throw new EntityNotFoundError('Cheque not found');
    return this.repository.history(chequeId, company);
  }
}
