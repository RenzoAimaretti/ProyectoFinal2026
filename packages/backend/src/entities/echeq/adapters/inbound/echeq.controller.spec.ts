import { Response } from 'express';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { EcheqController } from './echeq.controller';
import { CreateEcheqUseCase } from '../../application/use-cases/create-echeq.use-case';
import { SetEcheqPaymentUseCase } from '../../application/use-cases/set-echeq-payment.use-case';
import { SetEcheqOutgoingPaymentUseCase } from '../../application/use-cases/set-echeq-outgoing-payment.use-case';
import { FindEcheqUseCase } from '../../application/use-cases/find-echeq.use-case';
import { ListEcheqsUseCase } from '../../application/use-cases/list-echeqs.use-case';
import { ListPendingEcheqsUseCase } from '../../application/use-cases/list-pending-echeqs.use-case';
import { ConciliateEcheqUseCase } from '../../application/use-cases/conciliate-echeq.use-case';
import { RejectEcheqUseCase } from '../../application/use-cases/reject-echeq.use-case';
import { ListEcheqHistoryUseCase } from '../../application/use-cases/list-echeq-history.use-case';
import {
  AttachEcheqPhotoUseCase,
  ReadEcheqPhotoUseCase,
} from '../../application/use-cases/echeq-photo.use-cases';
import {
  DuplicateEntityError,
  EntityNotFoundError,
  InvalidInputError,
  InvalidRelationError,
  InvalidStateTransitionError,
} from '../../domain/errors';

const req = { user: { id: 'actor', firmaId: 'firm', tenantId: 'tenant' } };
const body = {
  code: '1',
  issuer: 'issuer',
  amount: 20,
  direction: 'RECIBIDO' as const,
  dueDate: '2026-12-01',
};
function controller(
  overrides: {
    create?: object;
    find?: object;
    list?: object;
    pending?: object;
    conciliate?: object;
    reject?: object;
    setPayment?: object;
  } = {},
) {
  return new EcheqController(
    (overrides.create ?? {}) as CreateEcheqUseCase,
    (overrides.find ?? {}) as FindEcheqUseCase,
    (overrides.list ?? {}) as ListEcheqsUseCase,
    (overrides.pending ?? {}) as ListPendingEcheqsUseCase,
    (overrides.conciliate ?? {}) as ConciliateEcheqUseCase,
    (overrides.reject ?? {}) as RejectEcheqUseCase,
    {} as ListEcheqHistoryUseCase,
    {} as AttachEcheqPhotoUseCase,
    {} as ReadEcheqPhotoUseCase,
    (overrides.setPayment ?? {}) as SetEcheqPaymentUseCase,
    {} as SetEcheqOutgoingPaymentUseCase,
  );
}

describe('EcheqController', () => {
  it('scopes history and private comprobante routes to the JWT firma', async () => {
    const history = { execute: jest.fn(() => Promise.resolve([])) };
    const attach = { execute: jest.fn(() => Promise.resolve()) };
    const read = {
      execute: jest.fn(() =>
        Promise.resolve({
          mimeType: 'application/pdf',
          bytes: Buffer.from('pdf'),
        }),
      ),
    };
    const api = new EcheqController(
      {} as CreateEcheqUseCase,
      {} as FindEcheqUseCase,
      {} as ListEcheqsUseCase,
      {} as ListPendingEcheqsUseCase,
      {} as ConciliateEcheqUseCase,
      {} as RejectEcheqUseCase,
      history as unknown as ListEcheqHistoryUseCase,
      attach as unknown as AttachEcheqPhotoUseCase,
      read as unknown as ReadEcheqPhotoUseCase,
      {} as SetEcheqPaymentUseCase,
      {} as SetEcheqOutgoingPaymentUseCase,
    );
    await api.history('id', req);
    await api.uploadPhoto('id', req, { dataUrl: 'data-url' });
    const headers: Record<string, string> = {};
    await api.downloadPhoto('id', req, {
      setHeader: (name: string, value: string) => {
        headers[name] = value;
      },
    } as unknown as Response);
    expect(history.execute).toHaveBeenCalledWith('id', 'firm');
    expect(attach.execute).toHaveBeenCalledWith('id', 'firm', 'data-url');
    expect(read.execute).toHaveBeenCalledWith('id', 'firm');
    expect(headers['Cache-Control']).toBe('private, no-store');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
  });

  it('uses the JWT firma for every route', async () => {
    const create = { execute: jest.fn().mockResolvedValue({}) };
    const find = { execute: jest.fn().mockResolvedValue({}) };
    const list = { execute: jest.fn().mockResolvedValue([]) };
    const pending = { execute: jest.fn().mockResolvedValue([]) };
    const conciliate = { execute: jest.fn().mockResolvedValue({}) };
    const reject = { execute: jest.fn().mockResolvedValue({}) };
    const api = controller({ create, find, list, pending, conciliate, reject });
    await api.create(req, body);
    await api.findOne('id', req);
    await api.findAll(req, 'PENDIENTE');
    await api.pending(req);
    await api.conciliate('id', req, {
      status: 'ACREDITADO',
      settlementDate: '2026-11-19',
    });
    await api.reject('id', req, { notes: 'reason' });
    expect(create.execute).toHaveBeenCalledWith('firm', body);
    expect(find.execute).toHaveBeenCalledWith('id', 'firm');
    expect(list.execute).toHaveBeenCalledWith('firm', 'PENDIENTE');
    expect(pending.execute).toHaveBeenCalledWith('firm');
    expect(conciliate.execute).toHaveBeenCalledWith(
      'firm',
      'id',
      'ACREDITADO',
      '2026-11-19',
      'actor',
    );
    expect(reject.execute).toHaveBeenCalledWith(
      'firm',
      'id',
      'reason',
      'actor',
    );
  });

  it('scopes payment link updates to JWT firma and maps foreign payments to not found', async () => {
    const setPayment = {
      execute: jest.fn().mockResolvedValue({ paymentId: 'paid' }),
    };
    const api = controller({ setPayment });
    await expect(
      api.setPayment('id', req, { paymentId: 'paid' }),
    ).resolves.toEqual({ paymentId: 'paid' });
    expect(setPayment.execute).toHaveBeenCalledWith('firm', 'id', 'paid');
    setPayment.execute.mockRejectedValueOnce(
      new EntityNotFoundError('Payment not found'),
    );
    await expect(
      api.setPayment('id', req, { paymentId: 'foreign' }),
    ).rejects.toThrow(NotFoundException);
    setPayment.execute.mockRejectedValueOnce(
      new InvalidRelationError('Wrong method'),
    );
    await expect(
      api.setPayment('id', req, { paymentId: 'wrong' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('maps missing to 404, duplicate and invalid transition to 409, input to 400', async () => {
    await expect(
      controller({
        find: {
          execute: jest
            .fn()
            .mockRejectedValue(new EntityNotFoundError('Missing')),
        },
      }).findOne('id', req),
    ).rejects.toThrow(NotFoundException);
    await expect(
      controller({
        create: {
          execute: jest
            .fn()
            .mockRejectedValue(new DuplicateEntityError('Duplicate')),
        },
      }).create(req, body),
    ).rejects.toThrow(ConflictException);
    await expect(
      controller({
        conciliate: {
          execute: jest
            .fn()
            .mockRejectedValue(new InvalidStateTransitionError('Invalid')),
        },
      }).conciliate('id', req, {
        status: 'DEBITADO',
        settlementDate: '2026-11-19',
      }),
    ).rejects.toThrow(ConflictException);
    await expect(
      controller({
        create: {
          execute: jest.fn().mockRejectedValue(new InvalidInputError('Bad')),
        },
      }).create(req, body),
    ).rejects.toThrow(BadRequestException);
    await expect(
      controller({
        create: {
          execute: jest
            .fn()
            .mockRejectedValue(new EntityNotFoundError('Payment not found')),
        },
      }).create(req, body),
    ).rejects.toThrow(NotFoundException);
    await expect(
      controller({
        create: {
          execute: jest
            .fn()
            .mockRejectedValue(new InvalidRelationError('Wrong method')),
        },
      }).create(req, body),
    ).rejects.toThrow(BadRequestException);
  });
});
