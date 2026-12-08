import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard';
import { Roles } from '../../../../auth/decorators/roles.decorator';
import { RolesGuard } from '../../../../auth/guards/roles.guard';
import { ConciliateEcheqUseCase } from '../../application/use-cases/conciliate-echeq.use-case';
import { CreateEcheqUseCase } from '../../application/use-cases/create-echeq.use-case';
import { SetEcheqPaymentUseCase } from '../../application/use-cases/set-echeq-payment.use-case';
import { SetEcheqOutgoingPaymentUseCase } from '../../application/use-cases/set-echeq-outgoing-payment.use-case';
import { FindEcheqUseCase } from '../../application/use-cases/find-echeq.use-case';
import { ListEcheqsUseCase } from '../../application/use-cases/list-echeqs.use-case';
import { ListPendingEcheqsUseCase } from '../../application/use-cases/list-pending-echeqs.use-case';
import { RejectEcheqUseCase } from '../../application/use-cases/reject-echeq.use-case';
import { ListEcheqHistoryUseCase } from '../../application/use-cases/list-echeq-history.use-case';
import {
  AttachEcheqPhotoUseCase,
  ReadEcheqPhotoUseCase,
} from '../../application/use-cases/echeq-photo.use-cases';
import { EcheqStatus } from '../../domain/echeq.rules';
import {
  DuplicateEntityError,
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
  InvalidStateTransitionError,
  PhotoAlreadyAttachedError,
} from '../../domain/errors';
import { CreateEcheqDto } from './dto/create-echeq.dto';

type RequestWithUser = {
  user: { id: string; firmaId: string; tenantId: string };
};

@Controller('echeqs')
@UseGuards(JwtAuthGuard, RolesGuard)
export class EcheqController {
  constructor(
    private readonly createEcheq: CreateEcheqUseCase,
    private readonly findEcheq: FindEcheqUseCase,
    private readonly listEcheqs: ListEcheqsUseCase,
    private readonly pendingEcheqs: ListPendingEcheqsUseCase,
    private readonly conciliateEcheq: ConciliateEcheqUseCase,
    private readonly rejectEcheq: RejectEcheqUseCase,
    private readonly listHistory: ListEcheqHistoryUseCase,
    private readonly attachPhoto: AttachEcheqPhotoUseCase,
    private readonly readPhoto: ReadEcheqPhotoUseCase,
    private readonly setEcheqPayment: SetEcheqPaymentUseCase,
    private readonly setEcheqOutgoingPayment: SetEcheqOutgoingPaymentUseCase,
  ) {}

  @Roles('ADMIN', 'SUPERVISOR')
  @Post()
  async create(@Req() req: RequestWithUser, @Body() body: CreateEcheqDto) {
    try {
      return await this.createEcheq.execute(req.user.firmaId, body);
    } catch (error) {
      this.translate(error);
    }
  }

  @Roles('ADMIN', 'SUPERVISOR')
  @Get()
  async findAll(
    @Req() req: RequestWithUser,
    @Query('status') status?: EcheqStatus,
  ) {
    try {
      return await this.listEcheqs.execute(req.user.firmaId, status);
    } catch (error) {
      this.translate(error);
    }
  }

  @Roles('ADMIN', 'SUPERVISOR')
  @Get('pending')
  async pending(@Req() req: RequestWithUser) {
    try {
      return await this.pendingEcheqs.execute(req.user.firmaId);
    } catch (error) {
      this.translate(error);
    }
  }

  @Roles('ADMIN', 'SUPERVISOR')
  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: RequestWithUser) {
    try {
      return await this.findEcheq.execute(id, req.user.firmaId);
    } catch (error) {
      this.translate(error);
    }
  }

  @Roles('ADMIN', 'SUPERVISOR')
  @Get(':id/history')
  async history(@Param('id') id: string, @Req() req: RequestWithUser) {
    try {
      return await this.listHistory.execute(id, req.user.firmaId);
    } catch (error) {
      this.translate(error);
    }
  }

  @Roles('ADMIN', 'SUPERVISOR')
  @Post(':id/photo')
  async uploadPhoto(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() body: { dataUrl?: unknown },
  ) {
    try {
      await this.attachPhoto.execute(id, req.user.firmaId, body?.dataUrl);
      return { attached: true };
    } catch (error) {
      this.translate(error);
    }
  }

  @Roles('ADMIN', 'SUPERVISOR')
  @Get(':id/photo')
  async downloadPhoto(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    try {
      const photo = await this.readPhoto.execute(id, req.user.firmaId);
      response.setHeader('Content-Type', photo.mimeType);
      response.setHeader(
        'Content-Disposition',
        'attachment; filename="echeq-photo"',
      );
      response.setHeader('Cache-Control', 'private, no-store');
      response.setHeader('X-Content-Type-Options', 'nosniff');
      return new StreamableFile(photo.bytes);
    } catch (error) {
      this.translate(error);
    }
  }

  @Roles('ADMIN', 'SUPERVISOR')
  @Patch(':id/conciliate')
  async conciliate(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() body: { status: EcheqStatus; settlementDate: string },
  ) {
    try {
      return await this.conciliateEcheq.execute(
        req.user.firmaId,
        id,
        body?.status,
        body?.settlementDate,
        req.user.id,
      );
    } catch (error) {
      this.translate(error);
    }
  }

  @Roles('ADMIN', 'SUPERVISOR')
  @Patch(':id/reject')
  async reject(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() body: { notes?: string | null },
  ) {
    try {
      return await this.rejectEcheq.execute(
        req.user.firmaId,
        id,
        body?.notes,
        req.user.id,
      );
    } catch (error) {
      this.translate(error);
    }
  }

  @Roles('ADMIN', 'SUPERVISOR')
  @Patch(':id/payment')
  async setPayment(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() body: { paymentId: string | null },
  ) {
    try {
      return await this.setEcheqPayment.execute(
        req.user.firmaId,
        id,
        body?.paymentId,
      );
    } catch (error) {
      this.translate(error);
    }
  }

  @Roles('ADMIN', 'SUPERVISOR')
  @Patch(':id/outgoing-payment')
  async setOutgoingPayment(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() body: { outgoingPaymentId: string | null },
  ) {
    try {
      return await this.setEcheqOutgoingPayment.execute(
        req.user.firmaId,
        id,
        body?.outgoingPaymentId,
      );
    } catch (error) {
      this.translate(error);
    }
  }

  private translate(error: unknown): never {
    if (error instanceof PhotoAlreadyAttachedError)
      throw new ConflictException(error.message);
    if (error instanceof EntityNotFoundError)
      throw new NotFoundException(error.message);
    if (
      error instanceof DuplicateEntityError ||
      error instanceof InvalidStateTransitionError
    )
      throw new ConflictException(error.message);
    if (
      error instanceof InvalidInputError ||
      error instanceof InvalidRelationError
    )
      throw new BadRequestException(error.message);
    throw error;
  }
}
