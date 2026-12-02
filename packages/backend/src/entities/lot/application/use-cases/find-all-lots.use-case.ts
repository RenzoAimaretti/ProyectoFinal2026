import { LotRepositoryPort } from '../lot.ports';
import { LotRecord } from '../lot.types';
import { LotBoundingBox } from '../../domain/lot-bounding-box';

export class FindAllLotsUseCase {
  constructor(private readonly repository: LotRepositoryPort) {}

  async execute(tenantId: string, bbox?: unknown): Promise<LotRecord[]> {
    if (bbox === undefined) return this.repository.findAllByTenantId(tenantId);
    return this.repository.findAllInBounds({ tenantId }, LotBoundingBox.fromQuery(bbox));
  }

  async executeByClient(clientId: string, bbox?: unknown): Promise<LotRecord[]> {
    if (bbox === undefined) return this.repository.findAllByClientId(clientId);
    return this.repository.findAllInBounds({ clientId }, LotBoundingBox.fromQuery(bbox));
  }
}
