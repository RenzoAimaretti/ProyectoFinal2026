import type {
  ClientUserReaderPort,
  ClientUserScope,
} from '../../../client/application/client.ports';
import { buildClientDashboard } from '../../domain/client-dashboard.rules';
import type {
  ClientDashboardFilters,
  ClientDashboardOutput,
} from '../../domain/client-dashboard.types';
import { ClientNotLinkedError, InvalidInputError } from '../../domain/errors';
import type {
  ClientDashboardClockPort,
  ClientDashboardReaderPort,
  ClientDashboardStockReaderPort,
} from '../client-dashboard.ports';

export class GetClientDashboardUseCase {
  constructor(
    private readonly clientUserReader: ClientUserReaderPort,
    private readonly dashboardReader: ClientDashboardReaderPort,
    private readonly stockReader: ClientDashboardStockReaderPort,
    private readonly clock: ClientDashboardClockPort,
  ) {}

  async execute(
    scope: ClientUserScope,
    filters?: ClientDashboardFilters,
  ): Promise<ClientDashboardOutput> {
    if (typeof scope?.userId !== 'string' || scope.userId.trim().length === 0) {
      throw new InvalidInputError('userId is required');
    }
    if (
      typeof scope?.tenantId !== 'string' ||
      scope.tenantId.trim().length === 0
    ) {
      throw new InvalidInputError('tenantId is required');
    }

    const clientId = await this.clientUserReader.findClientIdByUserId({
      userId: scope.userId.trim(),
      tenantId: scope.tenantId.trim(),
    });
    if (!clientId) {
      throw new ClientNotLinkedError(
        'Authenticated user is not linked to a client',
      );
    }

    const [source, stockBalance] = await Promise.all([
      this.dashboardReader.readClientSourceData(clientId),
      this.stockReader.readStockBalance(clientId),
    ]);

    if (!source) {
      throw new ClientNotLinkedError(
        'Authenticated user is not linked to a client',
      );
    }

    return buildClientDashboard(source, stockBalance, this.clock.now(), filters);
  }
}
