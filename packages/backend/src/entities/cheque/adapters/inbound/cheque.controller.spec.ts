import { Response } from 'express';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { ChequeController } from './cheque.controller';
import { CreateChequeUseCase } from '../../application/use-cases/create-cheque.use-case';
import { SetChequePaymentUseCase } from '../../application/use-cases/set-cheque-payment.use-case';
import { FindChequeUseCase } from '../../application/use-cases/find-cheque.use-case';
import { ListChequesUseCase } from '../../application/use-cases/list-cheques.use-case';
import { ChangeChequeStatusUseCase } from '../../application/use-cases/change-cheque-status.use-case';
import { ListChequeHistoryUseCase } from '../../application/use-cases/list-cheque-history.use-case';
import {
  AttachChequePhotoUseCase,
  ReadChequePhotoUseCase,
} from '../../application/use-cases/cheque-photo.use-cases';
import {
  DuplicateEntityError,
  EntityNotFoundError,
  InvalidRelationError,
  InvalidStateTransitionError,
} from '../../domain/errors';

const req = { user: { id: 'actor', firmaId: 'firm', tenantId: 'tenant' } };
const body = {
  number: '1',
  issuer: 'issuer',
  dueDate: '2026-12-01',
  amount: 20,
};

describe('ChequeController', () => {
  it('scopes history and private photo routes to the JWT firma', async () => {
    const history = { execute: jest.fn(() => Promise.resolve([])) };
    const attach = { execute: jest.fn(() => Promise.resolve()) };
    const read = {
      execute: jest.fn(() =>
        Promise.resolve({ mimeType: 'image/png', bytes: Buffer.from('png') }),
      ),
    };
    const controller = new ChequeController(
      {} as CreateChequeUseCase,
      {} as FindChequeUseCase,
      {} as ListChequesUseCase,
      {} as ChangeChequeStatusUseCase,
      history as unknown as ListChequeHistoryUseCase,
      attach as unknown as AttachChequePhotoUseCase,
      read as unknown as ReadChequePhotoUseCase,
      {} as SetChequePaymentUseCase,
    );
    await controller.history('id', req);
    await controller.uploadPhoto('id', 'front', req, { dataUrl: 'data-url' });
    const headers: Record<string, string> = {};
    await controller.downloadPhoto('id', 'back', req, {
      setHeader: (name: string, value: string) => {
        headers[name] = value;
      },
    } as unknown as Response);
    expect(history.execute).toHaveBeenCalledWith('id', 'firm');
    expect(attach.execute).toHaveBeenCalledWith(
      'id',
      'firm',
      'front',
      'data-url',
    );
    expect(read.execute).toHaveBeenCalledWith('id', 'firm', 'back');
    expect(headers['Cache-Control']).toBe('private, no-store');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
  });

  it('passes only the JWT firma and maps create data', async () => {
    const create = { execute: jest.fn().mockResolvedValue({ id: 'cheque' }) };
    const controller = new ChequeController(
      create as unknown as CreateChequeUseCase,
      {} as FindChequeUseCase,
      {} as ListChequesUseCase,
      {} as ChangeChequeStatusUseCase,
      {} as ListChequeHistoryUseCase,
      {} as AttachChequePhotoUseCase,
      {} as ReadChequePhotoUseCase,
      {} as SetChequePaymentUseCase,
    );
    await controller.create(req, {
      ...body,
      companyId: 'other',
    } as typeof body);
    expect(create.execute).toHaveBeenCalledWith('firm', {
      ...body,
      companyId: 'other',
    });
  });

  it('scopes reads and status changes and translates not found without leaking', async () => {
    const find = {
      execute: jest
        .fn()
        .mockRejectedValue(new EntityNotFoundError('Not found')),
    };
    const list = { execute: jest.fn().mockResolvedValue([]) };
    const change = {
      execute: jest
        .fn()
        .mockRejectedValue(new EntityNotFoundError('Not found')),
    };
    const controller = new ChequeController(
      {} as CreateChequeUseCase,
      find as unknown as FindChequeUseCase,
      list as unknown as ListChequesUseCase,
      change as unknown as ChangeChequeStatusUseCase,
      {} as ListChequeHistoryUseCase,
      {} as AttachChequePhotoUseCase,
      {} as ReadChequePhotoUseCase,
      {} as SetChequePaymentUseCase,
    );
    await expect(controller.findOne('cheque', req)).rejects.toThrow(
      NotFoundException,
    );
    await controller.findAll(req, 'DEPOSITADO');
    await expect(
      controller.changeStatus('cheque', req, { status: 'COBRADO' }),
    ).rejects.toThrow(NotFoundException);
    expect(find.execute).toHaveBeenCalledWith('cheque', 'firm');
    expect(list.execute).toHaveBeenCalledWith('firm', 'DEPOSITADO');
    expect(change.execute).toHaveBeenCalledWith(
      'firm',
      'cheque',
      'COBRADO',
      'actor',
      undefined,
    );
  });

  it('maps missing payment to 404 and wrong payment method to 400', async () => {
    const create = { execute: jest.fn() };
    const controller = new ChequeController(
      create as unknown as CreateChequeUseCase,
      {} as FindChequeUseCase,
      {} as ListChequesUseCase,
      {} as ChangeChequeStatusUseCase,
      {} as ListChequeHistoryUseCase,
      {} as AttachChequePhotoUseCase,
      {} as ReadChequePhotoUseCase,
      {} as SetChequePaymentUseCase,
    );
    create.execute.mockRejectedValueOnce(
      new EntityNotFoundError('Payment not found'),
    );
    await expect(controller.create(req, body)).rejects.toThrow(
      NotFoundException,
    );
    create.execute.mockRejectedValueOnce(
      new InvalidRelationError('Wrong method'),
    );
    await expect(controller.create(req, body)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('scopes payment link updates to JWT firma and translates payment errors', async () => {
    const link = {
      execute: jest.fn().mockResolvedValue({ paymentId: 'paid' }),
    };
    const controller = new ChequeController(
      {} as CreateChequeUseCase,
      {} as FindChequeUseCase,
      {} as ListChequesUseCase,
      {} as ChangeChequeStatusUseCase,
      {} as ListChequeHistoryUseCase,
      {} as AttachChequePhotoUseCase,
      {} as ReadChequePhotoUseCase,
      link as unknown as SetChequePaymentUseCase,
    );
    await expect(
      controller.setPayment('id', req, { paymentId: 'paid' }),
    ).resolves.toEqual({ paymentId: 'paid' });
    expect(link.execute).toHaveBeenCalledWith('firm', 'id', 'paid');
    link.execute.mockRejectedValueOnce(
      new EntityNotFoundError('Payment not found'),
    );
    await expect(
      controller.setPayment('id', req, { paymentId: 'foreign' }),
    ).rejects.toThrow(NotFoundException);
    link.execute.mockRejectedValueOnce(
      new InvalidRelationError('Wrong method'),
    );
    await expect(
      controller.setPayment('id', req, { paymentId: 'wrong' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('translates duplicate to conflict and illegal transitions to bad request', async () => {
    const create = {
      execute: jest
        .fn()
        .mockRejectedValue(new DuplicateEntityError('Duplicate')),
    };
    const change = {
      execute: jest
        .fn()
        .mockRejectedValue(new InvalidStateTransitionError('Invalid')),
    };
    const controller = new ChequeController(
      create as unknown as CreateChequeUseCase,
      {} as FindChequeUseCase,
      {} as ListChequesUseCase,
      change as unknown as ChangeChequeStatusUseCase,
      {} as ListChequeHistoryUseCase,
      {} as AttachChequePhotoUseCase,
      {} as ReadChequePhotoUseCase,
      {} as SetChequePaymentUseCase,
    );
    await expect(controller.create(req, body)).rejects.toThrow(
      ConflictException,
    );
    await expect(
      controller.changeStatus('cheque', req, { status: 'COBRADO' }),
    ).rejects.toThrow(BadRequestException);
  });
});
