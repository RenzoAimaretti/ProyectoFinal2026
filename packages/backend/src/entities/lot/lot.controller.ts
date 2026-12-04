import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Get,
  Param,
  Put,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/decorators/roles.decorator';
import { CreateLotInput, UpdateLotInput } from './application/lot.types';
import { LotService } from './lot.service';

type RequestWithUser = {
  user: {
    id: string;
    tenantId: string;
    role: string;
  };
};

@Controller('lots')
export class LotController {
  constructor(private readonly service: LotService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'OPERARIO', 'PRODUCTOR', 'VETERINARIO')
  @Get()
  findAll(@Req() req: RequestWithUser, @Query('bbox') bbox?: string) {
    if (bbox === undefined) return this.service.findAllForUser(req.user.tenantId, req.user.id, req.user.role);
    return this.service.findAllForUser(
      req.user.tenantId,
      req.user.id,
      req.user.role,
      bbox,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'OPERARIO')
  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: RequestWithUser) {
    return this.service.findOne(id, req.user.tenantId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR')
  @Post()
  create(@Req() req: RequestWithUser, @Body() data: CreateLotInput) {
    return this.service.create(req.user.tenantId, {
      name: data.name,
      farmId: data.farmId,
      ...(data.coords !== undefined ? { coords: data.coords } : {}),
      ...(data.polygon !== undefined ? { polygon: data.polygon } : {}),
      ...(data.crop !== undefined ? { crop: data.crop } : {}),
      ...(data.campaign !== undefined ? { campaign: data.campaign } : {}),
      area: data.area,
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(@Param('id') id: string, @Req() req: RequestWithUser) {
    return this.service.delete(id, req.user.tenantId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR')
  @Put(':id')
  update(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() data: UpdateLotInput,
  ) {
    return this.service.update(id, req.user.tenantId, {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.farmId !== undefined ? { farmId: data.farmId } : {}),
      ...(data.coords !== undefined ? { coords: data.coords } : {}),
      ...(data.polygon !== undefined ? { polygon: data.polygon } : {}),
      ...(data.area !== undefined ? { area: data.area } : {}),
      ...(data.crop !== undefined ? { crop: data.crop } : {}),
      ...(data.campaign !== undefined ? { campaign: data.campaign } : {}),
      ...(data.active !== undefined ? { active: data.active } : {}),
    });
  }
}
