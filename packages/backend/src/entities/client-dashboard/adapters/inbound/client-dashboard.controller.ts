import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../../../auth/guards/roles.guard';
import { GenerateClientReportSummaryUseCase } from '../../application/use-cases/generate-client-report-summary.use-case';
import { GetClientDashboardUseCase } from '../../application/use-cases/get-client-dashboard.use-case';
import {
  ClientNotLinkedError,
  FarmNotFoundError,
  InvalidInputError,
} from '../../domain/errors';

type RequestWithUser = {
  user: {
    id: string;
    role: string;
    tenantId: string;
  };
};

/**
 * HTTP inbound adapter for the client portal dashboard (`GET /clients/me/dashboard`).
 *
 * Strictly restricted to `PRODUCTOR` and always resolves the client identity
 * from the authenticated user id — never from a query parameter.
 */
@Controller('clients/me/dashboard')
export class ClientDashboardController {
  constructor(
    private readonly getClientDashboard: GetClientDashboardUseCase,
    private readonly generateReportSummary: GenerateClientReportSummaryUseCase,
  ) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('PRODUCTOR')
  @Get()
  async findMine(
    @Req() req: RequestWithUser,
    @Query('farmId') farmId?: string,
    @Query('campaign') campaign?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    try {
      return await this.getClientDashboard.execute(
        { userId: req.user.id, tenantId: req.user.tenantId },
        {
          farmId,
          campaign,
          from,
          to,
        },
      );
    } catch (error) {
      this.rethrowMappedError(error);
    }
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('PRODUCTOR')
  @Get('report-summary')
  async getReportSummary(
    @Req() req: RequestWithUser,
    @Query('farmId') farmId?: string,
    @Query('campaign') campaign?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('periodLabel') periodLabel?: string,
    @Query('metrics') metrics?: string,
  ) {
    const selectedMetrics = metrics
      ? metrics
          .split(',')
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
      : undefined;

    try {
      return await this.generateReportSummary.execute(
        { userId: req.user.id, tenantId: req.user.tenantId },
        {
          farmId,
          campaign,
          from,
          to,
          periodLabel,
          selectedMetrics,
        },
      );
    } catch (error) {
      this.rethrowMappedError(error);
    }
  }

  private rethrowMappedError(error: unknown): never {
    if (
      error instanceof ClientNotLinkedError ||
      error instanceof FarmNotFoundError
    ) {
      throw new NotFoundException(error.message);
    }
    if (error instanceof InvalidInputError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}
