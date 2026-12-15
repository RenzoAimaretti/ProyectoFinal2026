import type { MachineUsageDTO } from '@/api/client';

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
