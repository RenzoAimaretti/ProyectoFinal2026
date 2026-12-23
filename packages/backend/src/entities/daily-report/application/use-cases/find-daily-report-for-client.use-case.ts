import { EntityNotFoundError } from '../../domain/errors';
import { DailyReportRepositoryPort } from '../daily-report.ports';
import { DailyReportRecord } from '../daily-report.types';
import { assertRequiredString } from '../daily-report.validation';

/**
 * S8.7: reads a daily report only when its lot belongs to the given client
 * (lot -> farm -> client), the scope of a field owner (PRODUCTOR).
 */
export class FindDailyReportForClientUseCase {
  constructor(private readonly repository: DailyReportRepositoryPort) {}

  async execute(clientId: string, id: string): Promise<DailyReportRecord> {
    const client = assertRequiredString(clientId, 'clientId');
    const reportId = assertRequiredString(id, 'id');

    const report = await this.repository.findByIdForClient(reportId, client);

    if (!report) {
      throw new EntityNotFoundError(
        `No se encontró el parte diario ${reportId}`,
      );
    }

    return report;
  }
}
