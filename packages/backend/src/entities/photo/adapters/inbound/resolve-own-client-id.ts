import { NotFoundException } from '@nestjs/common';
import { ClientUserReaderPort } from '../../../client/application/client.ports';

/**
 * Resolves the client a PRODUCTOR user is linked to (`Client.userId`), inside
 * the caller's tenant. A user with no linked client gets a 404, so the photo
 * routes never reveal whether the requested entity exists. Shared by every
 * photo route that lets a PRODUCTOR read their own client's photos.
 */
export async function resolveOwnClientId(
  clientUserReader: ClientUserReaderPort,
  user: { id: string; tenantId: string },
): Promise<string> {
  const clientId = await clientUserReader.findClientIdByUserId({
    userId: user.id,
    tenantId: user.tenantId,
  });

  if (!clientId) {
    throw new NotFoundException(
      'El usuario autenticado no está vinculado a un cliente',
    );
  }

  return clientId;
}
