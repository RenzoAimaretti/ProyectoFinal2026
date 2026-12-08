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
import { ChangeChequeStatusUseCase } from '../../application/use-cases/change-cheque-status.use-case';
import { CreateChequeUseCase } from '../../application/use-cases/create-cheque.use-case';
import { SetChequePaymentUseCase } from '../../application/use-cases/set-cheque-payment.use-case';
import { FindChequeUseCase } from '../../application/use-cases/find-cheque.use-case';
import { ListChequesUseCase } from '../../application/use-cases/list-cheques.use-case';
import { ListChequeHistoryUseCase } from '../../application/use-cases/list-cheque-history.use-case';
import {
  AttachChequePhotoUseCase,
  ReadChequePhotoUseCase,
} from '../../application/use-cases/cheque-photo.use-cases';
import { ChequeStatus } from '../../domain/cheque-status';
import {
  DuplicateEntityError,
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
  InvalidStateTransitionError,
  PhotoAlreadyAttachedError,
} from '../../domain/errors';
import { CreateChequeDto } from './dto/create-cheque.dto';

type RequestWithUser = {
  user: { id: string; firmaId: string; tenantId: string };
};

@Controller('cheques')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ChequeController {
  constructor(
    private readonly createCheque: CreateChequeUseCase,
    private readonly findCheque: FindChequeUseCase,
    private readonly listCheques: ListChequesUseCase,
    private readonly changeChequeStatus: ChangeChequeStatusUseCase,
    private readonly listHistory: ListChequeHistoryUseCase,
    private readonly attachPhoto: AttachChequePhotoUseCase,
    private readonly readPhoto: ReadChequePhotoUseCase,
    private readonly setChequePayment: SetChequePaymentUseCase,
  ) {}

  @Roles('ADMIN', 'SUPERVISOR')
  @Post()
  async create(@Req() req: RequestWithUser, @Body() body: CreateChequeDto) {
    try {
      return await this.createCheque.execute(req.user.firmaId, body);
    } catch (error) {
      this.translate(error);
    }
  }

  @Roles('ADMIN', 'SUPERVISOR')
  @Get()
  async findAll(
    @Req() req: RequestWithUser,
    @Query('status') status?: ChequeStatus,
  ) {
    try {
      return await this.listCheques.execute(req.user.firmaId, status);
    } catch (error) {
      this.translate(error);
    }
  }

  @Roles('ADMIN', 'SUPERVISOR')
  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: RequestWithUser) {
    try {
      return await this.findCheque.execute(id, req.user.firmaId);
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
  @Post(':id/photos/:slot')
  async uploadPhoto(
    @Param('id') id: string,
    @Param('slot') slot: string,
    @Req() req: RequestWithUser,
    @Body() body: { dataUrl?: unknown },
  ) {
    try {
      await this.attachPhoto.execute(id, req.user.firmaId, slot, body?.dataUrl);
      return { attached: true };
    } catch (error) {
      this.translate(error);
    }
  }

  @Roles('ADMIN', 'SUPERVISOR')
  @Get(':id/photos/:slot')
  async downloadPhoto(
    @Param('id') id: string,
    @Param('slot') slot: string,
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    try {
      const photo = await this.readPhoto.execute(id, req.user.firmaId, slot);
      response.setHeader('Content-Type', photo.mimeType);
      response.setHeader(
        'Content-Disposition',
        'attachment; filename="cheque-photo"',
      );
      response.setHeader('Cache-Control', 'private, no-store');
      response.setHeader('X-Content-Type-Options', 'nosniff');
      return new StreamableFile(photo.bytes);
    } catch (error) {
      this.translate(error);
    }
  }

  @Roles('ADMIN', 'SUPERVISOR')
  @Patch(':id/status')
  async changeStatus(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() body: { status: ChequeStatus; reason?: string },
  ) {
    try {
      return await this.changeChequeStatus.execute(
        req.user.firmaId,
        id,
        body?.status,
        req.user.id,
        body?.reason,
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
      return await this.setChequePayment.execute(
        req.user.firmaId,
        id,
        body?.paymentId,
      );
    } catch (error) {
      this.translate(error);
    }
  }

  private translate(error: unknown): never {
    if (error instanceof EntityNotFoundError)
      throw new NotFoundException(error.message);
    if (error instanceof PhotoAlreadyAttachedError)
      throw new ConflictException(error.message);
    if (error instanceof DuplicateEntityError)
      throw new ConflictException(error.message);
    if (
      error instanceof InvalidInputError ||
      error instanceof InvalidRelationError ||
      error instanceof InvalidStateTransitionError
    )
      throw new BadRequestException(error.message);
    throw error;
  }
}
