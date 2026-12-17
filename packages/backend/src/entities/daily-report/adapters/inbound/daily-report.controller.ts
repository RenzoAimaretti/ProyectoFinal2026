import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../../../auth/guards/roles.guard';
import { Roles } from '../../../../auth/decorators/roles.decorator';
import {
  CLIENT_USER_READER,
  ClientUserReaderPort,
} from '../../../client/application/client.ports';
import { resolveOwnClientId } from '../../../photo/adapters/inbound/resolve-own-client-id';
import { PhotoRecord } from '../../../photo/application/photo.types';
import { AttachPhotoFromDataUrlUseCase } from '../../../photo/application/use-cases/attach-photo-from-data-url.use-case';
import { ListEntityPhotosUseCase } from '../../../photo/application/use-cases/list-entity-photos.use-case';
import { ReadEntityPhotoUseCase } from '../../../photo/application/use-cases/read-entity-photo.use-case';
import {
  EntityNotFoundError as PhotoNotFoundError,
  InvalidInputError as PhotoInvalidInputError,
  PhotoIdConflictError,
  PhotoLimitExceededError,
} from '../../../photo/domain/errors';
import { dailyReportPhotoUrl } from '../../application/daily-report-photo-url';
import {
  CreateDailyReportInput,
  CreateDailyReportItemInput,
} from '../../application/daily-report.types';
import { ApproveDailyReportUseCase } from '../../application/use-cases/approve-daily-report.use-case';
import { CreateDailyReportUseCase } from '../../application/use-cases/create-daily-report.use-case';
import { FindDailyReportForClientUseCase } from '../../application/use-cases/find-daily-report-for-client.use-case';
import { FindDailyReportUseCase } from '../../application/use-cases/find-daily-report.use-case';
import { FindDailyReportsByCompanyUseCase } from '../../application/use-cases/find-daily-reports-by-company.use-case';
import { RejectDailyReportUseCase } from '../../application/use-cases/reject-daily-report.use-case';
import {
  EntityNotFoundError,
  InsufficientStockError,
  InvalidInputError,
  InvalidRelationError,
  InvalidStateTransitionError,
} from '../../domain/errors';

type RequestWithUser = {
  user: {
    id: string;
    role?: string;
    tenantId: string;
    firmaId: string;
  };
};

type DailyReportBody = {
  id?: string;
  taskId: string;
  date: string;
  hectares: number;
  hours: number;
  crop?: string | null;
  campaign?: string | null;
  harvestedKg?: number | null;
  items: CreateDailyReportItemInput[];
};

type RejectDailyReportBody = {
  reason?: string;
};

type AttachDailyReportPhotoBody = {
  id?: string;
  dataUrl: string;
  orderIndex?: number;
};

const DAILY_REPORT_ENTITY_TYPE = 'PARTE_DIARIO';

@Controller('daily-reports')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'SUPERVISOR', 'OPERARIO')
export class DailyReportController {
  constructor(
    private readonly createDailyReport: CreateDailyReportUseCase,
    private readonly findDailyReport: FindDailyReportUseCase,
    private readonly findByCompany: FindDailyReportsByCompanyUseCase,
    private readonly approveDailyReport: ApproveDailyReportUseCase,
    private readonly rejectDailyReport: RejectDailyReportUseCase,
    private readonly listEntityPhotos: ListEntityPhotosUseCase,
    private readonly attachPhoto: AttachPhotoFromDataUrlUseCase,
    private readonly readPhoto: ReadEntityPhotoUseCase,
    private readonly findDailyReportForClient: FindDailyReportForClientUseCase,
    @Inject(CLIENT_USER_READER)
    private readonly clientUserReader: ClientUserReaderPort,
  ) {}

  @UseGuards(JwtAuthGuard)
  @Post()
  async create(@Req() req: RequestWithUser, @Body() body: DailyReportBody) {
    const companyId = req.user.firmaId;
    const operatorId = req.user.id;

    const input: CreateDailyReportInput = {
      id: body.id,
      operatorId,
      taskId: body.taskId,
      date: body.date,
      hectares: body.hectares,
      hours: body.hours,
      ...(body.crop !== undefined ? { crop: body.crop } : {}),
      ...(body.campaign !== undefined ? { campaign: body.campaign } : {}),
      ...(body.harvestedKg !== undefined
        ? { harvestedKg: body.harvestedKg }
        : {}),
      items: body.items,
    };

    try {
      return await this.createDailyReport.execute(companyId, input);
    } catch (error) {
      if (error instanceof EntityNotFoundError) {
        throw new NotFoundException(error.message);
      }

      if (
        error instanceof InvalidInputError ||
        error instanceof InvalidRelationError
      ) {
        throw new BadRequestException(error.message);
      }

      throw error;
    }
  }

  @UseGuards(JwtAuthGuard)
  @Get()
  async findAllByCompany(@Req() req: RequestWithUser) {
    const companyId = req.user.firmaId;

    return this.findByCompany.execute(companyId);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: RequestWithUser) {
    const companyId = req.user.firmaId;

    try {
      return await this.findDailyReport.execute(id, companyId);
    } catch (error) {
      if (error instanceof EntityNotFoundError) {
        throw new NotFoundException(error.message);
      }

      if (
        error instanceof InvalidInputError ||
        error instanceof InvalidRelationError
      ) {
        throw new BadRequestException(error.message);
      }

      throw error;
    }
  }

  @UseGuards(JwtAuthGuard)
  @Roles('ADMIN', 'SUPERVISOR')
  @Post(':id/approve')
  async approve(@Param('id') id: string, @Req() req: RequestWithUser) {
    const companyId = req.user.firmaId;
    const approvedBy = req.user.id;

    try {
      return await this.approveDailyReport.execute(companyId, id, approvedBy);
    } catch (error) {
      this.translateDecisionError(error);
    }
  }

  @UseGuards(JwtAuthGuard)
  @Roles('ADMIN', 'SUPERVISOR')
  @Post(':id/reject')
  async reject(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() body: RejectDailyReportBody,
  ) {
    const companyId = req.user.firmaId;

    try {
      return await this.rejectDailyReport.execute(companyId, id, body?.reason as string);
    } catch (error) {
      this.translateDecisionError(error);
    }
  }

  /**
   * S8.3: daily report photos follow the reception ones. Every photo route
   * first checks the report belongs to the caller's company (the scope of
   * `GET /daily-reports/:id`) and keeps the roles of the controller. The upload
   * may carry the client photo id (S8.2): a replay into the same report answers
   * the stored photo with the usual 201, an id stored for another entity 409.
   */
  @UseGuards(JwtAuthGuard)
  @Post(':id/photos')
  async attachPhotoToReport(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() body: AttachDailyReportPhotoBody,
  ) {
    try {
      await this.findDailyReport.execute(id, req.user.firmaId);

      const photo = await this.attachPhoto.execute(
        DAILY_REPORT_ENTITY_TYPE,
        id,
        {
          id: body?.id,
          dataUrl: body?.dataUrl,
          orderIndex: body?.orderIndex,
        },
      );

      return this.toPhotoResponse(photo);
    } catch (error) {
      this.translatePhotoError(error);
    }
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id/photos')
  async findPhotos(@Param('id') id: string, @Req() req: RequestWithUser) {
    try {
      await this.findDailyReport.execute(id, req.user.firmaId);

      const photos = await this.listEntityPhotos.execute(
        DAILY_REPORT_ENTITY_TYPE,
        id,
      );

      return photos.map((photo) => this.toPhotoResponse(photo));
    } catch (error) {
      this.translatePhotoError(error);
    }
  }

  /**
   * Photo files are never public: their bytes are served only here. This is
   * the only daily report route open to a PRODUCTOR (S8.7), and only for a
   * report on a lot of their own client; the other roles keep the company
   * scope.
   */
  @UseGuards(JwtAuthGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'OPERARIO', 'PRODUCTOR')
  @Get(':id/photos/:photoId/file')
  async photoFile(
    @Param('id') id: string,
    @Param('photoId') photoId: string,
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    try {
      await this.assertReportFileInScope(id, req.user);

      const photo = await this.readPhoto.execute(
        DAILY_REPORT_ENTITY_TYPE,
        id,
        photoId,
      );

      response.setHeader('Content-Type', photo.mimeType);
      response.setHeader(
        'Content-Disposition',
        'inline; filename="daily-report-photo"',
      );
      response.setHeader('Cache-Control', 'private, no-store');
      response.setHeader('X-Content-Type-Options', 'nosniff');

      return new StreamableFile(photo.bytes);
    } catch (error) {
      this.translatePhotoError(error);
    }
  }

  /**
   * Mirrors the reception photo routes: a PRODUCTOR is limited to their own
   * client's reports, every other role to the reports of their company.
   */
  private async assertReportFileInScope(
    id: string,
    user: RequestWithUser['user'],
  ): Promise<void> {
    if (user.role === 'PRODUCTOR') {
      const clientId = await resolveOwnClientId(this.clientUserReader, user);
      await this.findDailyReportForClient.execute(clientId, id);
      return;
    }

    await this.findDailyReport.execute(id, user.firmaId);
  }

  /** The stored file path never leaves the server. */
  private toPhotoResponse(photo: PhotoRecord) {
    return {
      id: photo.id,
      entityType: photo.entityType,
      entityId: photo.entityId,
      url: dailyReportPhotoUrl(photo.entityId, photo.id),
      orderIndex: photo.orderIndex,
      createdAt: photo.createdAt,
    };
  }

  private translatePhotoError(error: unknown): never {
    if (
      error instanceof EntityNotFoundError ||
      error instanceof PhotoNotFoundError
    ) {
      throw new NotFoundException(error.message);
    }

    if (
      error instanceof PhotoLimitExceededError ||
      error instanceof PhotoIdConflictError
    ) {
      throw new ConflictException(error.message);
    }

    if (
      error instanceof InvalidInputError ||
      error instanceof PhotoInvalidInputError
    ) {
      throw new BadRequestException(error.message);
    }

    throw error;
  }

  /**
   * Uniform translation of decision errors shared by approve and reject. The
   * stock shortage keeps its structured body so the client can explain which
   * input could not cover the consumed quantity.
   */
  private translateDecisionError(error: unknown): never {
    if (error instanceof EntityNotFoundError) {
      throw new NotFoundException(error.message);
    }

    if (error instanceof InsufficientStockError) {
      throw new ConflictException({
        statusCode: 409,
        code: 'INSUFFICIENT_STOCK',
        message: error.message,
        clientId: error.clientId,
        inputId: error.inputId,
        required: error.required,
        available: error.available,
      });
    }

    if (error instanceof InvalidStateTransitionError) {
      throw new ConflictException(error.message);
    }

    if (
      error instanceof InvalidInputError ||
      error instanceof InvalidRelationError
    ) {
      throw new BadRequestException(error.message);
    }

    throw error;
  }
}
