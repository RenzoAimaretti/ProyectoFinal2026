import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../../../auth/guards/roles.guard';
import { CreateOutgoingPaymentInput } from '../../application/outgoing-payment.types';
import {
  CreateOutgoingPaymentUseCase,
  FindOutgoingPaymentUseCase,
  ListOutgoingPaymentsUseCase,
} from '../../application/use-cases/outgoing-payment.use-cases';
import {
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
} from '../../domain/errors';

type RequestWithUser = { user: { firmaId: string; tenantId: string } };
@Controller('outgoing-payments')
@UseGuards(JwtAuthGuard, RolesGuard)
export class OutgoingPaymentController {
  constructor(
    private readonly createPayment: CreateOutgoingPaymentUseCase,
    private readonly findPayment: FindOutgoingPaymentUseCase,
    private readonly listPayments: ListOutgoingPaymentsUseCase,
  ) {}
  @Roles('ADMIN', 'SUPERVISOR')
  @Post()
  async create(
    @Req() req: RequestWithUser,
    @Body() body: CreateOutgoingPaymentInput,
  ) {
    try {
      return await this.createPayment.execute(
        req.user.firmaId,
        req.user.tenantId,
        body,
      );
    } catch (error) {
      this.translate(error);
    }
  }
  @Roles('ADMIN', 'SUPERVISOR')
  @Get()
  async findAll(
    @Req() req: RequestWithUser,
    @Query('supplierId') supplierId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    try {
      return await this.listPayments.execute(req.user.firmaId, {
        supplierId,
        from,
        to,
      });
    } catch (error) {
      this.translate(error);
    }
  }
  @Roles('ADMIN', 'SUPERVISOR')
  @Get(':id')
  async findOne(@Req() req: RequestWithUser, @Param('id') id: string) {
    try {
      return await this.findPayment.execute(req.user.firmaId, id);
    } catch (error) {
      this.translate(error);
    }
  }
  private translate(error: unknown): never {
    if (error instanceof EntityNotFoundError)
      throw new NotFoundException(error.message);
    if (
      error instanceof InvalidInputError ||
      error instanceof InvalidRelationError
    )
      throw new BadRequestException(error.message);
    throw error;
  }
}
