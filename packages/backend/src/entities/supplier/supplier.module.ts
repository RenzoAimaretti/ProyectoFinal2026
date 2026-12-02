import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { SupplierController } from './adapters/inbound/supplier.controller';
import { PrismaSupplierRepository } from './adapters/outbound/prisma-supplier.repository';
import {
  SUPPLIER_REPOSITORY,
  SupplierRepositoryPort,
} from './application/supplier.ports';
import {
  CreateSupplierUseCase,
  DeactivateSupplierUseCase,
  FindSupplierUseCase,
  ListSuppliersUseCase,
  UpdateSupplierUseCase,
} from './application/use-cases/supplier.use-cases';

@Module({
  imports: [PrismaModule],
  controllers: [SupplierController],
  providers: [
    PrismaSupplierRepository,
    { provide: SUPPLIER_REPOSITORY, useExisting: PrismaSupplierRepository },
    ...[
      ListSuppliersUseCase,
      FindSupplierUseCase,
      CreateSupplierUseCase,
      UpdateSupplierUseCase,
      DeactivateSupplierUseCase,
    ].map((useCase) => ({
      provide: useCase,
      useFactory: (repository: SupplierRepositoryPort) =>
        new useCase(repository),
      inject: [SUPPLIER_REPOSITORY],
    })),
  ],
})
export class SupplierModule {}
