import { MachineActivityType } from '../domain/machine-activity-type';
import { FuelMovement } from '../domain/fuel-movement';

export type MachineActivityRecord = {
  id: string;
  machineId: string;
  companyId: string;
  type: MachineActivityType;
  fuelMovement?: FuelMovement | null;
  date: Date;
  liters: number | null;
  receipt: string | null;
  hasReceipt?: boolean;
  cost: number | null;
  spareParts: string | null;
  usageHours: number | null;
  hectares: number | null;
  observations: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * The company is not part of the input: it is the scope the use case receives
 * from the caller and the firma that bears the cost.
 */
export type RegisterMachineActivityInput = {
  /**
   * Optional id generated on the device (uuid). When present the activity is
   * stored with exactly this id, so an offline outbox can retry the create
   * after a lost response without creating a duplicate.
   */
  id?: string;
  machineId: string;
  type: MachineActivityType | string;
  fuelMovement?: FuelMovement | string | null;
  date: string;
  liters?: number | null;
  receipt?: string | null;
  cost?: number | null;
  spareParts?: string | null;
  usageHours?: number | null;
  hectares?: number | null;
  observations?: string | null;
};

export type RegisterMachineActivityData = {
  /** Client-generated id; absent means the database generates it. */
  id?: string;
  machineId: string;
  companyId: string;
  type: MachineActivityType;
  fuelMovement?: FuelMovement | null;
  date: Date;
  liters: number | null;
  receipt: string | null;
  cost: number | null;
  spareParts: string | null;
  usageHours: number | null;
  hectares: number | null;
  observations: string | null;
};
