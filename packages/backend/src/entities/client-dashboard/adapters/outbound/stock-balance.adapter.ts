import { Injectable } from '@nestjs/common';
import { FindStockBalanceSummaryUseCase } from '../../../stock/application/use-cases/find-stock-balance-summary.use-case';
import type { ClientDashboardStockReaderPort } from '../../application/client-dashboard.ports';
import type { ClientDashboardStockItem } from '../../domain/client-dashboard.types';

@Injectable()
export class StockBalanceAdapter implements ClientDashboardStockReaderPort {
  constructor(
    private readonly findStockBalanceSummary: FindStockBalanceSummaryUseCase,
  ) {}

  readStockBalance(clientId: string): Promise<ClientDashboardStockItem[]> {
    return this.findStockBalanceSummary.execute(clientId);
  }
}
