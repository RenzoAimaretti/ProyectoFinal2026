export type SupplierRecord = {
  id: string;
  tenantId: string;
  name: string;
  cuit: string | null;
  phone: string | null;
  email: string | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  version: number;
  deleted: boolean;
};

export type SupplierInput = {
  name: string;
  cuit?: string | null;
  phone?: string | null;
  email?: string | null;
};
export type UpdateSupplierInput = Partial<SupplierInput>;
export type SupplierData = SupplierInput & { tenantId: string };
