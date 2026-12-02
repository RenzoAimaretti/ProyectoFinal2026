import { EntityNotFoundError, InvalidInputError } from '../../domain/errors';
import { ClientRepositoryPort, ClientUserScope } from '../client.ports';
import {
  ClientProfileRecord,
  UpdateClientProfileInput,
} from '../client.types';
import {
  assertRequiredString,
  normalizeNullableString,
} from '../client.validation';

export class UpdateClientProfileUseCase {
  constructor(private readonly repository: ClientRepositoryPort) {}

  async execute(
    scope: ClientUserScope,
    data: UpdateClientProfileInput,
  ): Promise<ClientProfileRecord> {
    const userId = assertRequiredString(scope.userId, 'userId');
    const tenantId = assertRequiredString(scope.tenantId, 'tenantId');

    const payload: UpdateClientProfileInput = {
      ...(data.firstName !== undefined
        ? { firstName: assertRequiredString(data.firstName, 'firstName') }
        : {}),
      ...(data.lastName !== undefined
        ? { lastName: assertRequiredString(data.lastName, 'lastName') }
        : {}),
      ...(data.phone !== undefined
        ? { phone: normalizeNullableString(data.phone, 'phone') }
        : {}),
      ...(data.address !== undefined
        ? { address: normalizeNullableString(data.address, 'address') }
        : {}),
    };

    if (Object.keys(payload).length === 0) {
      throw new InvalidInputError('No data provided for update');
    }

    const existing = await this.repository.findByUserId({ userId, tenantId });
    if (!existing) {
      throw new EntityNotFoundError(
        'The authenticated user is not linked to a client',
      );
    }

    return this.repository.updateProfileForUserId({ userId, tenantId }, payload);
  }
}
