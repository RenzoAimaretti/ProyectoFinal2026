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
  Req,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../../../auth/guards/roles.guard';
import {
  CreateSupplierUseCase,
  DeactivateSupplierUseCase,
  FindSupplierUseCase,
  ListSuppliersUseCase,
  UpdateSupplierUseCase,
} from '../../application/use-cases/supplier.use-cases';
import {
  SupplierInput,
  UpdateSupplierInput,
} from '../../application/supplier.types';
import {
  DuplicateEntityError,
  EntityNotFoundError,
  InvalidInputError,
} from '../../domain/errors';

type RequestWithUser = { user: { tenantId: string } };
@Controller('suppliers')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SupplierController {
  constructor(
    private readonly list: ListSuppliersUseCase,
    private readonly find: FindSupplierUseCase,
    private readonly createSupplier: CreateSupplierUseCase,
    private readonly updateSupplier: UpdateSupplierUseCase,
    private readonly deactivateSupplier: DeactivateSupplierUseCase,
  ) {}

  @Roles('ADMIN', 'SUPERVISOR')
  @Get()
  async findAll(@Req() req: RequestWithUser) {
    try {
      return await this.list.execute(req.user.tenantId);
    } catch (error) {
      this.translate(error);
    }
  }
  @Roles('ADMIN', 'SUPERVISOR')
  @Get(':id')
  async findOne(@Req() req: RequestWithUser, @Param('id') id: string) {
    try {
      return await this.find.execute(req.user.tenantId, id);
    } catch (error) {
      this.translate(error);
    }
  }
  @Roles('ADMIN', 'SUPERVISOR')
  @Post()
  async create(@Req() req: RequestWithUser, @Body() body: SupplierInput) {
    try {
      return await this.createSupplier.execute(req.user.tenantId, body);
    } catch (error) {
      this.translate(error);
    }
  }
  @Roles('ADMIN', 'SUPERVISOR')
  @Patch(':id')
  async update(
    @Req() req: RequestWithUser,
    @Param('id') id: string,
    @Body() body: UpdateSupplierInput,
  ) {
    try {
      return await this.updateSupplier.execute(req.user.tenantId, id, body);
    } catch (error) {
      this.translate(error);
    }
  }
  @Roles('ADMIN', 'SUPERVISOR')
  @Patch(':id/deactivate')
  async deactivate(@Req() req: RequestWithUser, @Param('id') id: string) {
    try {
      return await this.deactivateSupplier.execute(req.user.tenantId, id);
    } catch (error) {
      this.translate(error);
    }
  }
  private translate(error: unknown): never {
    if (error instanceof EntityNotFoundError)
      throw new NotFoundException(error.message);
    if (error instanceof DuplicateEntityError)
      throw new ConflictException(error.message);
    if (error instanceof InvalidInputError)
      throw new BadRequestException(error.message);
    throw error;
  }
}
