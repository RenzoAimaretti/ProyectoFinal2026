import { EntityNotFoundError } from '../../domain/errors';
import { ClientRepositoryPort, ClientUserScope } from '../client.ports';
import { ClientProfileRecord } from '../client.types';
import { assertRequiredString } from '../client.validation';

export class FindClientProfileUseCase {
  constructor(private readonly repository: ClientRepositoryPort) {}

  async execute(scope: ClientUserScope): Promise<ClientProfileRecord> {
    const userId = assertRequiredString(scope.userId, 'userId');
    const tenantId = assertRequiredString(scope.tenantId, 'tenantId');
    const profile = await this.repository.findProfileByUserId({ userId, tenantId });

    if (!profile) {
      throw new EntityNotFoundError(
        'The authenticated user is not linked to a client',
      );
    }

    return profile;
  }
}
