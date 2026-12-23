import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import {
  AlertMachineReaderPort,
  AlertServiceReaderPort,
  AlertUsageReaderPort,
  MachineService,
  UsageTotal,
} from '../../application/threshold.ports';

@Injectable()
export class PrismaAlertMachineReader implements AlertMachineReaderPort {
  constructor(private readonly prisma: PrismaService) {}

  async findAllByCompanyId(companyId: string) {
    const machines = await this.prisma.machine.findMany({
      where: { companyId },
      select: { id: true, companyId: true, type: true, name: true },
      orderBy: { name: 'asc' },
    });
    return machines;
  }
}

/** Argentina is a fixed UTC-3, without daylight saving. */
const ARGENTINA_OFFSET_MS = -3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The Argentine calendar day of an instant, as the UTC midnight a work date uses. */
function calendarDay(instant: Date): Date {
  const local = new Date(instant.getTime() + ARGENTINA_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
}

const USAGE_SUM = { usageHours: true, hectares: true } as const;

function toTotal(row: {
  machineId: string;
  _sum: { usageHours: number | null; hectares: number | null };
}): UsageTotal {
  return {
    machineId: row.machineId,
    usageHours: row._sum.usageHours ?? 0,
    hectares: row._sum.hectares ?? 0,
  };
}

@Injectable()
export class PrismaAlertUsageReader implements AlertUsageReaderPort {
  constructor(private readonly prisma: PrismaService) {}

  async totalsForCompany(companyId: string) {
    const totals = await this.prisma.machineUsage.groupBy({
      by: ['machineId'],
      where: { machine: { companyId } },
      _sum: USAGE_SUM,
    });
    return totals.map(toTotal);
  }

  async totalsSinceService(companyId: string, services: MachineService[]) {
    if (services.length === 0) return [];
    const totals = await this.prisma.machineUsage.groupBy({
      by: ['machineId'],
      where: {
        machine: { companyId },
        // Usage of the day of the service is taken as previous to it. A usage
        // without a work date is placed by the day it was recorded.
        OR: services.flatMap(({ machineId, date }) => {
          const day = calendarDay(date);
          const nextDayStart = new Date(day.getTime() + DAY_MS - ARGENTINA_OFFSET_MS);
          return [
            { machineId, workDate: { gt: day } },
            { machineId, workDate: null, createdAt: { gte: nextDayStart } },
          ];
        }),
      },
      _sum: USAGE_SUM,
    });
    return totals.map(toTotal);
  }
}

@Injectable()
export class PrismaAlertServiceReader implements AlertServiceReaderPort {
  constructor(private readonly prisma: PrismaService) {}

  async lastServices(companyId: string) {
    const rows = await this.prisma.machineActivity.groupBy({
      by: ['machineId'],
      where: { type: 'MANTENIMIENTO', machine: { companyId } },
      _max: { date: true },
    });
    return rows.flatMap(({ machineId, _max }) =>
      _max.date ? [{ machineId, date: _max.date }] : [],
    );
  }
}
