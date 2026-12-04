import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import {
  CLIENT_USER_READER,
  ClientUserReaderPort,
} from '../client/application/client.ports';
import { ClientModule } from '../client/client.module';
import { StockModule } from '../stock/stock.module';
import { ClientDashboardController } from './adapters/inbound/client-dashboard.controller';
import { GeminiReportSummaryAdapter } from './adapters/outbound/gemini-report-summary.adapter';
import { PrismaClientDashboardReader } from './adapters/outbound/prisma-client-dashboard.reader';
import { StockBalanceAdapter } from './adapters/outbound/stock-balance.adapter';
import { ClientDashboardSystemClock } from './adapters/outbound/system-clock';
import {
  CLIENT_DASHBOARD_CLOCK,
  CLIENT_DASHBOARD_READER,
  CLIENT_DASHBOARD_STOCK_READER,
  CLIENT_REPORT_SUMMARY_GENERATOR,
  ClientDashboardClockPort,
  ClientDashboardReaderPort,
  ClientDashboardStockReaderPort,
  ClientReportSummaryGeneratorPort,
} from './application/client-dashboard.ports';
import { GenerateClientReportSummaryUseCase } from './application/use-cases/generate-client-report-summary.use-case';
import { GetClientDashboardUseCase } from './application/use-cases/get-client-dashboard.use-case';

@Module({
  imports: [PrismaModule, ClientModule, StockModule],
  controllers: [ClientDashboardController],
  providers: [
    PrismaClientDashboardReader,
    StockBalanceAdapter,
    ClientDashboardSystemClock,
    GeminiReportSummaryAdapter,
    {
      provide: CLIENT_DASHBOARD_READER,
      useExisting: PrismaClientDashboardReader,
    },
    {
      provide: CLIENT_DASHBOARD_STOCK_READER,
      useExisting: StockBalanceAdapter,
    },
    {
      provide: CLIENT_DASHBOARD_CLOCK,
      useExisting: ClientDashboardSystemClock,
    },
    {
      provide: CLIENT_REPORT_SUMMARY_GENERATOR,
      useExisting: GeminiReportSummaryAdapter,
    },
    {
      provide: GetClientDashboardUseCase,
      useFactory: (
        clientUserReader: ClientUserReaderPort,
        dashboardReader: ClientDashboardReaderPort,
        stockReader: ClientDashboardStockReaderPort,
        clock: ClientDashboardClockPort,
      ) =>
        new GetClientDashboardUseCase(
          clientUserReader,
          dashboardReader,
          stockReader,
          clock,
        ),
      inject: [
        CLIENT_USER_READER,
        CLIENT_DASHBOARD_READER,
        CLIENT_DASHBOARD_STOCK_READER,
        CLIENT_DASHBOARD_CLOCK,
      ],
    },
    {
      provide: GenerateClientReportSummaryUseCase,
      useFactory: (
        getClientDashboard: GetClientDashboardUseCase,
        summaryGenerator: ClientReportSummaryGeneratorPort,
        clock: ClientDashboardClockPort,
      ) =>
        new GenerateClientReportSummaryUseCase(
          getClientDashboard,
          summaryGenerator,
          clock,
        ),
      inject: [
        GetClientDashboardUseCase,
        CLIENT_REPORT_SUMMARY_GENERATOR,
        CLIENT_DASHBOARD_CLOCK,
      ],
    },
  ],
  exports: [GetClientDashboardUseCase, GenerateClientReportSummaryUseCase],
})
export class ClientDashboardModule {}
