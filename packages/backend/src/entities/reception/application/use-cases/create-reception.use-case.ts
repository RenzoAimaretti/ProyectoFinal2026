import { InvalidRelationError } from '../../domain/errors';
import { RECEPTION_INITIAL_STATUS } from '../../domain/reception-status';
import {
  ReceptionClientReaderPort,
  ReceptionInputReaderPort,
  ReceptionRepositoryPort,
} from '../reception.ports';
import { CreateReceptionInput, ReceptionRecord } from '../reception.types';
import {
  assertOptionalUuid,
  assertRequiredDate,
  assertRequiredString,
  normalizeReceptionItems,
  resolveCatalogueUnits,
} from '../reception.validation';

/**
 * Creates a reception pending validation. `tenantId` is the caller tenant: the
 * client must belong to it (a client of another tenant is reported exactly like
 * a missing one, so ids of other tenants are not disclosed), and when the
 * client sends its own id, a retry of that id only resolves to the stored
 * reception inside this tenant.
 */
export class CreateReceptionUseCase {
  constructor(
    private readonly repository: ReceptionRepositoryPort,
    private readonly clientReader: ReceptionClientReaderPort,
    private readonly inputReader: ReceptionInputReaderPort,
  ) {}

  async execute(
    clientId: string,
    data: CreateReceptionInput,
    tenantId: string,
  ): Promise<ReceptionRecord> {
    const id = assertOptionalUuid(data.id, 'id');
    const client = assertRequiredString(clientId, 'clientId');
    const date = assertRequiredDate(data.date, 'date');
    const declaredItems = normalizeReceptionItems(data.items);

    const clientRecord = await this.clientReader.findById(client);
    if (!clientRecord || clientRecord.tenantId !== tenantId) {
      throw new InvalidRelationError(`No se encontró el cliente ${client}`);
    }

    const catalogue = await this.inputReader.findExistingForTenant(
      declaredItems.map((item) => item.inputId),
      clientRecord.tenantId,
    );

    return this.repository.create({
      id,
      tenantId,
      clientId: client,
      date,
      status: RECEPTION_INITIAL_STATUS,
      items: resolveCatalogueUnits(declaredItems, catalogue),
    });
  }
}
