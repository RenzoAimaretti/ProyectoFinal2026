import {
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../../auth/guards/jwt-auth.guard';
import {
  CLIENT_USER_READER,
  ClientUserReaderPort,
} from '../../../../entities/client/application/client.ports';
import { translateIntegrationError } from '../../../shared/adapters/inbound/integration-http-errors';
import { GetLotWeatherUseCase } from '../../application/use-cases/get-lot-weather.use-case';

type RequestWithUser = {
  user: {
    id: string;
    role: string;
    tenantId: string;
  };
};

/**
 * `@Controller('lots')` no colisiona con el `LotController` existente: las rutas
 * completas (`GET /lots/:lotId/weather` vs `GET /lots/:id`) son distintas.
 * El `tenantId` sale SIEMPRE del JWT, nunca del body/query (spec A9).
 * Un `PRODUCTOR` además queda restringido a los lotes de su propio cliente.
 */
@Controller('lots')
export class LotWeatherController {
  constructor(
    private readonly getLotWeather: GetLotWeatherUseCase,
    @Inject(CLIENT_USER_READER)
    private readonly clientUserReader: ClientUserReaderPort,
  ) {}

  @UseGuards(JwtAuthGuard)
  @Get(':lotId/weather')
  async findByLot(@Param('lotId') lotId: string, @Req() req: RequestWithUser) {
    let clientId: string | undefined;

    if (req.user.role === 'PRODUCTOR') {
      const ownClientId = await this.clientUserReader.findClientIdByUserId({
        userId: req.user.id,
        tenantId: req.user.tenantId,
      });
      if (!ownClientId) {
        throw new NotFoundException(`Lot with id ${lotId} not found`);
      }
      clientId = ownClientId;
    }

    try {
      return await this.getLotWeather.execute({
        lotId,
        tenantId: req.user.tenantId,
        ...(clientId !== undefined ? { clientId } : {}),
      });
    } catch (error) {
      translateIntegrationError(error);
    }
  }
}
