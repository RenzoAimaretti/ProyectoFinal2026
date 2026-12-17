import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import { dailyReportPhotoUrl } from '../../../daily-report/application/daily-report-photo-url';
import type { GeoJsonPolygon } from '../../../lot/domain/lot-polygon';
import type { LotLaborFact, LotRecipeFact } from '../../../lot/domain/lot-state';
import type { ClientDashboardReaderPort } from '../../application/client-dashboard.ports';
import type {
  ClientDashboardSourceApprovedReport,
  ClientDashboardSourceData,
  ClientDashboardSourceLot,
  ClientDashboardSourcePhoto,
  ClientDashboardSourceRecipe,
  ClientDashboardSourceTask,
} from '../../domain/client-dashboard.types';

@Injectable()
export class PrismaClientDashboardReader
  implements ClientDashboardReaderPort
{
  constructor(private readonly prisma: PrismaService) {}

  async readClientSourceData(
    clientId: string,
  ): Promise<ClientDashboardSourceData | null> {
    const client = await this.prisma.client.findFirst({
      where: { id: clientId, deleted: false },
      select: { id: true, name: true },
    });

    if (!client) {
      return null;
    }

    const [
      farms,
      lots,
      approvedReports,
      historyReports,
      tasks,
      activeRecipes,
      receptions,
    ] = await Promise.all([
      this.prisma.farm.findMany({
        where: { clientId, deleted: false },
        select: { id: true, name: true, location: true, surface: true },
        orderBy: [{ name: 'asc' }],
      }),
      this.prisma.lot.findMany({
        where: { deleted: false, farm: { clientId, deleted: false } },
        select: {
          id: true,
          farmId: true,
          name: true,
          coords: true,
          polygon: true,
          area: true,
          crop: true,
          campaign: true,
          active: true,
        },
        orderBy: [{ name: 'asc' }],
      }),
      this.prisma.dailyReport.findMany({
        where: {
          status: 'APROBADO',
          lot: { deleted: false, farm: { clientId, deleted: false } },
        },
        orderBy: [{ date: 'desc' }, { id: 'asc' }],
        select: {
          id: true,
          lotId: true,
          laborTypeId: true,
          date: true,
          hectares: true,
          hours: true,
          crop: true,
          campaign: true,
          harvestedKg: true,
          approvedAt: true,
          company: { select: { name: true } },
          laborType: { select: { name: true, kind: true } },
          lot: {
            select: {
              name: true,
              farmId: true,
              farm: { select: { name: true } },
            },
          },
          items: {
            orderBy: [{ id: 'asc' }],
            select: {
              id: true,
              inputId: true,
              quantity: true,
              unit: true,
              input: { select: { name: true } },
            },
          },
        },
      }),
      // History facts are used strictly inside domain rules to derive LotState
      // (matching PrismaLotHistoryReader); non-approved reports are never exposed.
      this.prisma.dailyReport.findMany({
        where: {
          status: { not: 'RECHAZADO' },
          lot: { deleted: false, farm: { clientId, deleted: false } },
        },
        select: {
          lotId: true,
          date: true,
          laborType: { select: { kind: true } },
        },
      }),
      this.prisma.task.findMany({
        where: {
          deleted: false,
          status: { not: 'CANCELADA' },
          lot: { deleted: false, farm: { clientId, deleted: false } },
        },
        select: {
          id: true,
          lotId: true,
          status: true,
          prescriptionStatus: true,
          startedAt: true,
          finishedAt: true,
          laborType: { select: { name: true, kind: true } },
          lot: {
            select: {
              name: true,
              farmId: true,
              farm: { select: { name: true } },
            },
          },
        },
      }),
      this.prisma.recipe.findMany({
        where: {
          status: 'ACTIVA',
          lot: { deleted: false, farm: { clientId, deleted: false } },
        },
        orderBy: [{ date: 'desc' }],
        select: {
          id: true,
          lotId: true,
          date: true,
          crop: true,
          pest: true,
          observations: true,
          sprayVolume: true,
          sprayVolumeUnit: true,
          reapplicationDate: true,
          items: {
            orderBy: [{ loadOrder: 'asc' }],
            select: {
              id: true,
              dose: true,
              dosageBasis: true,
              unit: true,
              input: { select: { name: true, unit: true } },
            },
          },
        },
      }),
      this.prisma.reception.findMany({
        where: { clientId },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        select: {
          id: true,
          date: true,
          status: true,
          _count: { select: { items: true } },
        },
      }),
    ]);

    const approvedReportIds = approvedReports.map((report) => report.id);
    const photos =
      approvedReportIds.length > 0
        ? await this.prisma.photo.findMany({
            where: {
              entityType: 'PARTE_DIARIO',
              entityId: { in: approvedReportIds },
            },
            orderBy: [{ orderIndex: 'asc' }, { createdAt: 'asc' }],
            select: {
              id: true,
              entityId: true,
              orderIndex: true,
            },
          })
        : [];

    const photosByReportId = new Map<string, ClientDashboardSourcePhoto[]>();
    for (const photo of photos) {
      const bucket = photosByReportId.get(photo.entityId);
      const mapped: ClientDashboardSourcePhoto = {
        id: photo.id,
        entityId: photo.entityId,
        url: dailyReportPhotoUrl(photo.entityId, photo.id),
        orderIndex: photo.orderIndex,
      };
      if (bucket) bucket.push(mapped);
      else photosByReportId.set(photo.entityId, [mapped]);
    }

    const laborsByLotId = new Map<string, LotLaborFact[]>();
    for (const report of historyReports) {
      appendToMap(laborsByLotId, report.lotId, {
        kind: report.laborType.kind,
        occurredAt: report.date,
      });
    }
    for (const task of tasks) {
      if (task.status === 'FINALIZADA' && task.finishedAt !== null) {
        appendToMap(laborsByLotId, task.lotId, {
          kind: task.laborType.kind,
          occurredAt: task.finishedAt,
        });
      }
    }

    const recipesByLotId = new Map<string, LotRecipeFact[]>();
    for (const recipe of activeRecipes) {
      appendToMap(recipesByLotId, recipe.lotId, { occurredAt: recipe.date });
    }

    const mappedLots: ClientDashboardSourceLot[] = lots.map((lot) => ({
      id: lot.id,
      farmId: lot.farmId,
      name: lot.name,
      coords: lot.coords,
      polygon: (lot.polygon as GeoJsonPolygon | null) ?? null,
      area: lot.area,
      crop: lot.crop ?? null,
      campaign: lot.campaign ?? null,
      active: lot.active,
      history: {
        labors: laborsByLotId.get(lot.id) ?? [],
        recipes: recipesByLotId.get(lot.id) ?? [],
      },
    }));

    const mappedApprovedReports: ClientDashboardSourceApprovedReport[] =
      approvedReports.map((report) => ({
        id: report.id,
        lotId: report.lotId,
        lotName: report.lot.name,
        farmId: report.lot.farmId,
        farmName: report.lot.farm.name,
        companyName: report.company.name,
        laborTypeId: report.laborTypeId,
        laborTypeName: report.laborType.name,
        laborKind: report.laborType.kind,
        date: report.date,
        hectares: report.hectares,
        hours: report.hours,
        crop: report.crop ?? null,
        campaign: report.campaign ?? null,
        harvestedKg: report.harvestedKg ?? null,
        approvedAt: report.approvedAt,
        items: report.items.map((item) => ({
          id: item.id,
          inputId: item.inputId,
          inputName: item.input.name,
          quantity: item.quantity,
          unit: item.unit,
        })),
        photos: photosByReportId.get(report.id) ?? [],
      }));

    const mappedTasks: ClientDashboardSourceTask[] = tasks.map((task) => ({
      id: task.id,
      lotId: task.lotId,
      lotName: task.lot.name,
      farmId: task.lot.farmId,
      farmName: task.lot.farm.name,
      laborTypeName: task.laborType.name,
      laborKind: task.laborType.kind,
      status: task.status as ClientDashboardSourceTask['status'],
      prescriptionStatus: task.prescriptionStatus,
      startedAt: task.startedAt,
      finishedAt: task.finishedAt,
    }));

    const mappedRecipes: ClientDashboardSourceRecipe[] = activeRecipes.map(
      (recipe) => ({
        id: recipe.id,
        lotId: recipe.lotId,
        date: recipe.date,
        crop: recipe.crop,
        pest: recipe.pest,
        observations: recipe.observations,
        sprayVolume: recipe.sprayVolume,
        sprayVolumeUnit: recipe.sprayVolumeUnit,
        reapplicationDate: recipe.reapplicationDate,
        items: recipe.items.map((item) => ({
          id: item.id,
          inputName: item.input.name,
          dose: item.dose,
          dosageBasis: item.dosageBasis,
          unit: item.unit ?? item.input.unit,
        })),
      }),
    );

    return {
      client,
      farms,
      lots: mappedLots,
      approvedReports: mappedApprovedReports,
      tasks: mappedTasks,
      activeRecipes: mappedRecipes,
      receptions: receptions.map((reception) => ({
        id: reception.id,
        date: reception.date,
        status: reception.status,
        itemsCount: reception._count.items,
      })),
    };
  }
}

function appendToMap<T>(
  map: Map<string, T[]>,
  key: string,
  value: T,
): void {
  const bucket = map.get(key);
  if (bucket) {
    bucket.push(value);
    return;
  }
  map.set(key, [value]);
}
