import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ROLES_KEY } from '../../auth/decorators/roles.decorator';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { LotController } from './lot.controller';
import { LotService } from './lot.service';

describe('LotController', () => {
  let controller: LotController;
  let service: {
    findAll: jest.Mock;
    findAllForUser: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };

  beforeEach(async () => {
    service = {
      findAll: jest.fn(),
      findAllForUser: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [LotController],
      providers: [{ provide: LotService, useValue: service }],
    }).compile();

    controller = module.get(LotController);
  });

  it('protects every route with JwtAuthGuard', () => {
    const methods = ['findAll', 'findOne', 'create', 'update', 'delete'] as const;

    for (const method of methods) {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        LotController.prototype[method],
      ) as Array<new (...args: never[]) => unknown> | undefined;

      expect(guards).toContain(JwtAuthGuard);
      expect(guards).toContain(RolesGuard);
    }
  });

  it('excludes INGENIERO from listing lots', () => {
    const roles = Reflect.getMetadata(
      ROLES_KEY,
      LotController.prototype.findAll,
    ) as string[] | undefined;

    expect(roles).toEqual([
      'ADMIN',
      'SUPERVISOR',
      'OPERARIO',
      'PRODUCTOR',
      'VETERINARIO',
    ]);
    expect(roles).not.toContain('INGENIERO');
  });

  it('restricts deletion to ADMIN/SUPERVISOR and delegates the tenant identity', async () => {
    expect(Reflect.getMetadata(ROLES_KEY, LotController.prototype.delete)).toEqual(['ADMIN', 'SUPERVISOR']);
    service.delete.mockResolvedValue(undefined);
    await expect(controller.delete('lot-1', { user: { id: 'user-1', tenantId: 'tenant-1', role: 'ADMIN' } })).resolves.toBeUndefined();
    expect(service.delete).toHaveBeenCalledWith('lot-1', 'tenant-1');
  });

  it('delegates tenant-scoped requests using req.user.tenantId', async () => {
    service.findAllForUser.mockResolvedValue([{ id: 'lot-1' }]);
    service.findOne.mockResolvedValue({ id: 'lot-1' });
    service.create.mockResolvedValue({ id: 'lot-2' });
    service.update.mockResolvedValue({ id: 'lot-1', name: 'Updated' });

    const req = { user: { id: 'user-1', tenantId: 'tenant-1', role: 'ADMIN' } };

    await expect(controller.findAll(req)).resolves.toEqual([{ id: 'lot-1' }]);
    await expect(controller.findOne('lot-1', req)).resolves.toEqual({
      id: 'lot-1',
    });
    await expect(
      controller.create(req, {
        name: 'North pasture',
        farmId: 'farm-1',
        coords: '0,0',
        area: 12.5,
        companyId: 'company-2',
      }),
    ).resolves.toEqual({ id: 'lot-2' });
    await expect(
      controller.update('lot-1', req, {
        name: 'Updated',
        farmId: 'farm-1',
        companyId: 'company-2',
      }),
    ).resolves.toEqual({ id: 'lot-1', name: 'Updated' });

    expect(service.findAllForUser).toHaveBeenCalledWith(
      'tenant-1',
      'user-1',
      'ADMIN',
    );
    expect(service.findOne).toHaveBeenCalledWith('lot-1', 'tenant-1');
    expect(service.create).toHaveBeenCalledWith('tenant-1', {
      name: 'North pasture',
      farmId: 'farm-1',
      coords: '0,0',
      area: 12.5,
    });
    expect(service.update).toHaveBeenCalledWith('lot-1', 'tenant-1', {
      name: 'Updated',
      farmId: 'farm-1',
    });
  });

  it('forwards the polygon to the service on create and on update', async () => {
    service.create.mockResolvedValue({ id: 'lot-2' });
    service.update.mockResolvedValue({ id: 'lot-1' });

    const req = { user: { id: 'user-1', tenantId: 'tenant-1', role: 'ADMIN' } };
    const polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0],
        ],
      ],
    };

    await controller.create(req, {
      name: 'North pasture',
      farmId: 'farm-1',
      polygon,
      area: 12.5,
    });
    await controller.update('lot-1', req, { polygon });

    expect(service.create).toHaveBeenCalledWith('tenant-1', {
      name: 'North pasture',
      farmId: 'farm-1',
      polygon,
      area: 12.5,
    });
    expect(service.update).toHaveBeenCalledWith('lot-1', 'tenant-1', { polygon });
  });

  it('forwards crop and campaign on create and update', async () => {
    service.create.mockResolvedValue({ id: 'lot-2' });
    service.update.mockResolvedValue({ id: 'lot-1' });

    const req = { user: { id: 'user-1', tenantId: 'tenant-1', role: 'ADMIN' } };

    await controller.create(req, {
      name: 'North pasture',
      farmId: 'farm-1',
      area: 12.5,
      crop: 'Soja',
      campaign: '2025/2026',
    });
    await controller.update('lot-1', req, { crop: null, campaign: '2026/2027' });

    expect(service.create).toHaveBeenCalledWith('tenant-1', {
      name: 'North pasture',
      farmId: 'farm-1',
      area: 12.5,
      crop: 'Soja',
      campaign: '2025/2026',
    });
    expect(service.update).toHaveBeenCalledWith('lot-1', 'tenant-1', {
      crop: null,
      campaign: '2026/2027',
    });
  });
});
