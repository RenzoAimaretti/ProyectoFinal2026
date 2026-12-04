import type {
  ClientDashboardSourceData,
  ClientDashboardStockItem,
} from '../domain/client-dashboard.types';

export const CLIENT_DASHBOARD_READER = Symbol('CLIENT_DASHBOARD_READER');
export const CLIENT_DASHBOARD_STOCK_READER = Symbol(
  'CLIENT_DASHBOARD_STOCK_READER',
);
export const CLIENT_DASHBOARD_CLOCK = Symbol('CLIENT_DASHBOARD_CLOCK');
export const CLIENT_REPORT_SUMMARY_GENERATOR = Symbol(
  'CLIENT_REPORT_SUMMARY_GENERATOR',
);

export interface ClientDashboardReaderPort {
  readClientSourceData(
    clientId: string,
  ): Promise<ClientDashboardSourceData | null>;
}

export interface ClientDashboardStockReaderPort {
  readStockBalance(clientId: string): Promise<ClientDashboardStockItem[]>;
}

export interface ClientDashboardClockPort {
  now(): Date;
}

export interface ClientReportSummaryGeneratorPort {
  generate(prompt: string): Promise<{ rawText: string; model: string } | null>;
}
