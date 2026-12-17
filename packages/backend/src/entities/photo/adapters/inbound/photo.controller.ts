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
import { FindReceptionByTenantUseCase } from '../../../reception/application/use-cases/find-reception-by-tenant.use-case';
import { FindReceptionUseCase } from '../../../reception/application/use-cases/find-reception.use-case';
import { receptionPhotoUrl } from '../../../reception/application/reception-photo-url';
import {
  EntityNotFoundError as ReceptionNotFoundError,
  InvalidInputError as ReceptionInvalidInputError,
} from '../../../reception/domain/errors';
import { PhotoRecord } from '../../application/photo.types';
import { AttachPhotoFromDataUrlUseCase } from '../../application/use-cases/attach-photo-from-data-url.use-case';
import { ListEntityPhotosUseCase } from '../../application/use-cases/list-entity-photos.use-case';
import { ReadEntityPhotoUseCase } from '../../application/use-cases/read-entity-photo.use-case';
import { resolveOwnClientId } from './resolve-own-client-id';
import {
  EntityNotFoundError,
  InvalidInputError,
  PhotoIdConflictError,
  PhotoLimitExceededError,
} from '../../domain/errors';

type RequestWithUser = {
  user: {
    id: string;
    role: string;
    tenantId: string;
  };
};

type AttachReceptionPhotoBody = {
  id?: string;
  dataUrl: string;
  orderIndex?: number;
};

const RECEPTION_ENTITY_TYPE = 'RECEPCION';

/**
 * HTTP inbound adapter for the photos of a reception.
 *
 * Every route verifies the target reception belongs to the caller before
 * touching the album: an ADMIN (or any non-PRODUCTOR role) reads it with the
 * tenant scope, while a PRODUCTOR is limited to the reception of their own
 * linked client, resolved through the same `ClientUserReaderPort` the reception
 * controller uses.
 *
 * Photo files are never public (H63): their bytes are served only by
 * `GET /receptions/:id/photos/:photoId/file`, after the same scope check, and
 * every response points `url` at that route.
 *
 * An upload may carry the client photo id (S8.2): a replay of a photo already
 * stored for this reception answers the stored photo with the usual 201, as a
 * replayed record does, and an id stored for another entity answers 409.
 */
@Controller('receptions')
export class PhotoController {
  constructor(
    private readonly attachPhoto: AttachPhotoFromDataUrlUseCase,
    private readonly listPhotos: ListEntityPhotosUseCase,
    private readonly readPhoto: ReadEntityPhotoUseCase,
    private readonly findReception: FindReceptionUseCase,
    private readonly findReceptionByTenant: FindReceptionByTenantUseCase,
    @Inject(CLIENT_USER_READER)
    private readonly clientUserReader: ClientUserReaderPort,
  ) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'OPERARIO', 'PRODUCTOR')
  @Post(':id/photos')
  async attach(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() body: AttachReceptionPhotoBody,
  ) {
    try {
      await this.assertReceptionInScope(id, req.user);

      const photo = await this.attachPhoto.execute(
        RECEPTION_ENTITY_TYPE,
        id,
        {
          id: body?.id,
          dataUrl: body?.dataUrl,
          orderIndex: body?.orderIndex,
        },
      );

      return this.toResponse(photo);
    } catch (error) {
      this.translate(error);
    }
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'OPERARIO', 'PRODUCTOR')
  @Get(':id/photos')
  async list(@Param('id') id: string, @Req() req: RequestWithUser) {
    try {
      await this.assertReceptionInScope(id, req.user);

      const photos = await this.listPhotos.execute(
        RECEPTION_ENTITY_TYPE,
        id,
      );

      return photos.map((photo) => this.toResponse(photo));
    } catch (error) {
      this.translate(error);
    }
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'OPERARIO', 'PRODUCTOR')
  @Get(':id/photos/:photoId/file')
  async file(
    @Param('id') id: string,
    @Param('photoId') photoId: string,
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    try {
      await this.assertReceptionInScope(id, req.user);

      const photo = await this.readPhoto.execute(
        RECEPTION_ENTITY_TYPE,
        id,
        photoId,
      );

      response.setHeader('Content-Type', photo.mimeType);
      response.setHeader(
        'Content-Disposition',
        'inline; filename="reception-photo"',
      );
      response.setHeader('Cache-Control', 'private, no-store');
      response.setHeader('X-Content-Type-Options', 'nosniff');

      return new StreamableFile(photo.bytes);
    } catch (error) {
      this.translate(error);
    }
  }

  private async assertReceptionInScope(
    id: string,
    user: RequestWithUser['user'],
  ): Promise<void> {
    if (user.role === 'PRODUCTOR') {
      const clientId = await resolveOwnClientId(this.clientUserReader, user);
      await this.findReception.execute(clientId, id);
      return;
    }

    await this.findReceptionByTenant.execute(id, user.tenantId);
  }

  private toResponse(photo: PhotoRecord) {
    return {
      id: photo.id,
      entityType: photo.entityType,
      entityId: photo.entityId,
      url: receptionPhotoUrl(photo.entityId, photo.id),
      orderIndex: photo.orderIndex,
      createdAt: photo.createdAt,
    };
  }

  private translate(error: unknown): never {
    if (
      error instanceof EntityNotFoundError ||
      error instanceof ReceptionNotFoundError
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
      error instanceof ReceptionInvalidInputError
    ) {
      throw new BadRequestException(error.message);
    }

    throw error;
  }
}
