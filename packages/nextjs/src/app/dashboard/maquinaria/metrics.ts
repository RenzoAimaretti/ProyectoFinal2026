import type { CreateMachineActivityBody, MachineActivityDTO, MachineAlertDTO, MachineStatus, MachineUsageDTO } from '@/api/client';

export function summarizeUsage(machineId: string, usages: Pick<MachineUsageDTO, 'machineId' | 'usageHours' | 'hectares'>[]) {
  return usages.reduce((totals, usage) => {
    if (usage.machineId === machineId) {
      totals.usageHours += usage.usageHours ?? 0;
      totals.hectares += usage.hectares ?? 0;
    }
    return totals;
  }, { usageHours: 0, hectares: 0 });
}

/**
 * `dd/mm/aaaa` of a date-only value such as a machine usage `workDate`. The
 * API returns it as UTC midnight (`2026-12-09T00:00:00.000Z`), so it is read
 * from the date part of the string instead of being converted to the browser
 * time zone, which west of UTC would show the previous day.
 */
export function formatCalendarDay(value: string | null | undefined): string {
  const match = typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "—";
}

export function canManageFleet(role?: string | null): boolean {
  return role === 'ADMIN';
}

/** Roles the API lets register a maintenance or a repair. */
export function canRegisterMaintenance(role?: string | null): boolean {
  return role === 'ADMIN' || role === 'SUPERVISOR';
}

/**
 * The limits a machine reached or is about to reach. They apply to the usage
 * since its last maintenance, and one within 10% of its value is actionable
 * even before it is reached.
 */
export function alertLimits(alert: Pick<MachineAlertDTO, 'hoursSinceService' | 'hectaresSinceService' | 'hoursLimit' | 'hectaresLimit'>) {
  return ([
    { label: "Horas", used: alert.hoursSinceService, limit: alert.hoursLimit, unit: "h" },
    { label: "Hectáreas", used: alert.hectaresSinceService, limit: alert.hectaresLimit, unit: "ha" },
  ]).flatMap(({ label, used, limit, unit }) =>
    limit !== null && limit > 0 && used >= limit * 0.9 ? [{ label, used, limit, unit }] : []);
}

export function latestDate(dates: string[]): string | null {
  if (dates.length === 0) return null;
  return dates.reduce((a, b) => (+new Date(a) >= +new Date(b) ? a : b));
}

/** Date of the last maintenance; a repair does not restart the counter. */
export function lastServiceDate(machineId: string, activities: Pick<MachineActivityDTO, 'machineId' | 'type' | 'date'>[]): string | null {
  return latestDate(activities
    .filter(activity => activity.machineId === machineId && activity.type === 'MANTENIMIENTO')
    .map(activity => activity.date));
}

/** `yyyy-mm-dd` of an instant in Argentina, which is a fixed UTC-3. */
export function argentineToday(now: Date = new Date()): string {
  return new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export type MaintenanceForm = {
  machineId: string;
  type: 'MANTENIMIENTO' | 'REPARACION';
  date: string;
  cost: string;
  spareParts: string;
  observations: string;
  /** How a repair leaves the machine; empty keeps its current status. */
  machineStatus: MachineStatus | '';
};

/** The status to save after a repair, or null when it does not change. */
export function machineStatusChange(form: Pick<MaintenanceForm, 'type' | 'machineStatus'>, current: MachineStatus): MachineStatus | null {
  if (form.type !== 'REPARACION' || !form.machineStatus || form.machineStatus === current) return null;
  return form.machineStatus;
}

/**
 * Validates the maintenance form and builds its request. The day is sent as
 * its first instant in Argentina, so today is never taken as a future date.
 */
export function maintenanceRequest(form: Omit<MaintenanceForm, 'machineStatus'>, today: string):
  | { body: CreateMachineActivityBody; error?: undefined }
  | { error: string; body?: undefined } {
  const cost = Number(form.cost);
  const spareParts = form.spareParts.trim();
  if (!form.machineId) return { error: 'Elegí la máquina.' };
  if (!form.date) return { error: 'Indicá la fecha.' };
  if (form.date > today) return { error: 'La fecha no puede ser futura.' };
  if (!Number.isFinite(cost) || cost <= 0) return { error: 'Indicá un costo mayor que 0.' };
  if (!spareParts) return { error: 'Indicá los repuestos o el trabajo realizado.' };
  return { body: {
    machineId: form.machineId,
    type: form.type,
    date: `${form.date}T00:00:00-03:00`,
    cost,
    spareParts,
    observations: form.observations.trim() || null,
  } };
}

/**
 * Common machine types offered in the panel. They are suggestions, not a closed
 * enum: any type already used by a machine or a threshold is merged in too.
 */
export const MACHINE_TYPE_DEFAULTS = [
  "Tractor",
  "Pulverizadora",
  "Sembradora",
  "Cosechadora",
  "Camioneta",
  "Acoplado",
  "Implemento",
] as const;

/**
 * Options for the machine-type and threshold-type selects. Values are trimmed
 * and deduplicated case-insensitively (keeping the first spelling), defaults
 * keep their curated order, and any other known type follows alphabetically.
 */
export function machineTypeOptions(known: (string | null | undefined)[]): string[] {
  const canonical = new Map<string, string>();
  const remember = (value: string | null | undefined) => {
    const trimmed = (value ?? "").trim();
    if (!trimmed) return;
    const key = trimmed.toLocaleLowerCase("es");
    if (!canonical.has(key)) canonical.set(key, trimmed);
  };

  MACHINE_TYPE_DEFAULTS.forEach(remember);
  known.forEach(remember);

  return [...canonical.values()].sort((a, b) => a.localeCompare(b, "es"));
}

/** Sentinel option value that reveals a free-text input for a brand-new type. */
export const NEW_MACHINE_TYPE_OPTION = "__new__";

/**
 * Resolves the type to persist from the select value plus the optional
 * free-text input shown for `NEW_MACHINE_TYPE_OPTION`. Trims the value and
 * returns an empty string when nothing usable was chosen.
 */
export function resolveMachineType(selection: string, custom: string): string {
  return (selection === NEW_MACHINE_TYPE_OPTION ? custom : selection).trim();
}
