import {
  ApproveDailyReportData,
  CreateDailyReportData,
  DailyReportRecord,
  RejectDailyReportData,
} from './daily-report.types';
import type { LaborKind } from '../../labor-type/domain/labor-kind';

export const DAILY_REPORT_REPOSITORY = Symbol('DAILY_REPORT_REPOSITORY');
export const DAILY_REPORT_COMPANY_READER = Symbol(
  'DAILY_REPORT_COMPANY_READER',
);
export const DAILY_REPORT_TASK_READER = Symbol('DAILY_REPORT_TASK_READER');
export const DAILY_REPORT_INPUT_READER = Symbol('DAILY_REPORT_INPUT_READER');
export const DAILY_REPORT_CLIENT_READER = Symbol('DAILY_REPORT_CLIENT_READER');
export const DAILY_REPORT_APPROVAL = Symbol('DAILY_REPORT_APPROVAL');
export const DAILY_REPORT_CLOCK = Symbol('DAILY_REPORT_CLOCK');
export const DAILY_REPORT_VALUATION_HOOK = Symbol(
  'DAILY_REPORT_VALUATION_HOOK',
);

export interface DailyReportRepositoryPort {
  create(data: CreateDailyReportData): Promise<DailyReportRecord>;
  findByIdForCompany(
    id: string,
    companyId: string,
  ): Promise<DailyReportRecord | null>;
  /**
   * An approved report whose lot belongs to the client (lot -> farm ->
   * client), on a lot and farm that are not deleted: exactly what the client
   * dashboard shows a field owner (S8.7).
   */
  findByIdForClient(
    id: string,
    clientId: string,
  ): Promise<DailyReportRecord | null>;
  findAllByCompany(companyId: string): Promise<DailyReportRecord[]>;
  /**
   * Records the terminal rejection of a pending report inside its company
   * scope. Rejection never moves stock; it only stores status and reason, which
   * must be atomic with the pending guard.
   */
  reject(data: RejectDailyReportData): Promise<DailyReportRecord>;
}

/**
 * Capability: approve a pending report and deduct the consumed stock of its
 * client. Both writes must be atomic, so they belong to one transaction.
 */
export interface DailyReportApprovalPort {
  approveWithStockDeduction(
    data: ApproveDailyReportData,
  ): Promise<DailyReportRecord>;
}

export interface DailyReportCompanyRecord {
  id: string;
  tenantId: string;
}

export interface DailyReportCompanyReaderPort {
  findById(id: string): Promise<DailyReportCompanyRecord | null>;
}

export interface DailyReportTaskRecord {
  id: string;
  lotId: string;
  laborTypeId: string;
  tenantId: string;
  laborKind?: LaborKind;
}

/**
 * The company belongs to the daily report, not to the task. The task is only
 * read to inherit its lot and labor type, and to corroborate that the task and
 * the company share the same tenant.
 */
export interface DailyReportTaskReaderPort {
  findByIdWithScope(id: string): Promise<DailyReportTaskRecord | null>;
}

export interface DailyReportInputReaderPort {
  findExistingIdsForTenant(
    inputIds: string[],
    tenantId: string,
  ): Promise<string[]>;
}

/**
 * Stock is attributed to the client that owns the worked lot, never to the firm
 * that reports the work, so approval resolves the client through the lot farm.
 */
export interface DailyReportClientReaderPort {
  findClientIdByLotId(lotId: string): Promise<string | null>;
}

export interface ClockPort {
  now(): Date;
}

/**
 * Capability: notify that a report approval was committed so it can be valued.
 * Contract: it NEVER throws and is called only after the approval transaction
 * (stock deduction included) has resolved, never inside it.
 */
export interface DailyReportValuationHookPort {
  onApproved(input: {
    companyId: string;
    reportId: string;
    approvedAt: Date;
  }): Promise<void>;
}
