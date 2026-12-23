"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { DashboardLayout } from "@/components/ui/layout";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Drawer,
  EmptyState,
  Modal,
  StatRow,
  TabButton,
  type Tone,
} from "@/components/ui/primitives";
import { Alert, useToast } from "@/components/ui/feedback";
import { SelectField, TextareaField, TextField } from "@/components/ui/form";
import { MachineTypeSelect } from "./MachineTypeSelect";
import { DataTable, type DataTableColumn } from "@/components/ui/table";
import { Pager, usePagination } from "@/components/ui/pagination";
import { MachineIcon, PlusIcon } from "@/components/ui/icons";
import { navItems } from "@/components/ui/nav";
import {
  alertLimits,
  argentineToday,
  canManageFleet,
  canRegisterMaintenance,
  formatCalendarDay,
  lastServiceDate,
  latestDate,
  machineTypeOptions,
  machineStatusChange,
  maintenanceRequest,
  summarizeUsage,
  type MaintenanceForm,
} from "./metrics";
import {
  ApiError,
  apiGet,
  createMachine,
  createMachineActivity,
  deleteMaintenanceThreshold,
  getConsolidatedMachineReport,
  getStoredUser,
  listMachineActivities,
  listMachineAlerts,
  listMachineUsages,
  listMaintenanceThresholds,
  listTasks,
  saveMaintenanceThreshold,
  updateMachine,
  MACHINE_STATUS_LABELS,
  MACHINE_ACTIVITY_TYPE_LABELS,
  type MachineActivityDTO,
  type MachineAlertDTO,
  type MachineUsageDTO,
  type MaintenanceThresholdDTO,
  type ConsolidatedMachineReportDTO,
  type TaskDTO,
  type MachineDTO,
  type MachineStatus,
} from "@/api/client";

type FleetTab = "maquinas" | "uso" | "historial" | "consolidacion";

const FLEET_TABS: { id: FleetTab; label: string }[] = [
  { id: "maquinas", label: "Máquinas" },
  { id: "uso", label: "Uso" },
  { id: "historial", label: "Historial" },
  { id: "consolidacion", label: "Consolidación" },
];
const PAGE_SIZE = 10;

const STATUS_TONE: Record<MachineStatus, Tone> = {
  ACTIVA: "green",
  MANTENIMIENTO: "wheat",
  FUERA_SERVICIO: "earth",
};

const STATUS_OPTIONS = (Object.keys(MACHINE_STATUS_LABELS) as MachineStatus[])
  .map(value => ({ value, label: MACHINE_STATUS_LABELS[value] }));

const dateFmt = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  return Number.isNaN(d.getTime()) ? value.slice(0, 10) : dateFmt.format(d);
}

function fmtNumber(value: number): string {
  return value.toLocaleString("es-AR", { maximumFractionDigits: 2 });
}

function fmtLiters(value: number): string {
  return `${fmtNumber(value)} L`;
}

/** Usage against its limit, such as `262 h de 250 h`. */
function counterText(used: number | undefined, limit: number | null | undefined, unit: string): string {
  if (used === undefined) return "—";
  return `${fmtNumber(used)} ${unit}${limit != null ? ` de ${fmtNumber(limit)} ${unit}` : ""}`;
}

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return "Tu sesión expiró. Volvé a iniciar sesión.";
    if (err.status === 400) return "Revisá los datos ingresados.";
    return `No se pudo completar la operación (código ${err.status}).`;
  }
  return "Ocurrió un error inesperado. Intentá nuevamente.";
}

type MachineSummary = {
  machine: MachineDTO;
  usageHours: number;
  hectares: number;
  activityCount: number;
  lastActivityAt: string | null;
  lastServiceAt: string | null;
};

type HistoryRow =
  | { kind: "usage"; record: MachineUsageDTO; machineId: string; date: string }
  | { kind: "activity"; record: MachineActivityDTO; machineId: string; date: string };

function summarize(machine: MachineDTO, activities: MachineActivityDTO[], usages: MachineUsageDTO[]): MachineSummary {
  const own = activities.filter((a) => a.machineId === machine.id);
  const { usageHours, hectares } = summarizeUsage(machine.id, usages);
  const lastActivityAt = latestDate(own.map((a) => a.date));
  const lastServiceAt = lastServiceDate(machine.id, activities);

  return {
    machine,
    usageHours,
    hectares,
    activityCount: own.length,
    lastActivityAt,
    lastServiceAt,
  };
}

export default function MaquinariaPage() {
  const { success, error: toastError } = useToast();

  const [machines, setMachines] = useState<MachineDTO[]>([]);
  const [activities, setActivities] = useState<MachineActivityDTO[]>([]);
  const [usages, setUsages] = useState<MachineUsageDTO[]>([]);
  const [tasks, setTasks] = useState<TaskDTO[]>([]);
  const [alerts, setAlerts] = useState<MachineAlertDTO[]>([]);
  const [thresholds, setThresholds] = useState<MaintenanceThresholdDTO[]>([]);
  const [report, setReport] = useState<ConsolidatedMachineReportDTO | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [role, setRole] = useState<string | null | undefined>(undefined);
  const [selected, setSelected] = useState<FleetTab>("maquinas");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [usagePage, setUsagePage] = useState(1);
  const [taskFilter, setTaskFilter] = useState("");
  const [machineFilter, setMachineFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [historyMachine, setHistoryMachine] = useState("");
  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [alertError, setAlertError] = useState<string | null>(null);
  const [thresholdError, setThresholdError] = useState<string | null>(null);
  const [selectedMachineId, setSelectedMachineId] = useState<string | null>(null);
  const adminVisible = role === "ADMIN" && canManageFleet(role);
  const tabs = role === "ADMIN" || role === "SUPERVISOR" ? FLEET_TABS : FLEET_TABS.slice(0, 3);
  const active = tabs.some(tab => tab.id === selected) ? selected : "maquinas";
  const typeOptions = useMemo(
    () => machineTypeOptions([...machines.map((m) => m.type), ...thresholds.map((t) => t.machineType)]),
    [machines, thresholds],
  );
  const [thresholdForm, setThresholdForm] = useState({ machineType: "", hoursLimit: "", hectaresLimit: "" });
  const [savingThreshold, setSavingThreshold] = useState(false);
  const [typeEditing, setTypeEditing] = useState<string | null>(null);
  const [typeValue, setTypeValue] = useState("");
  const [statusEditing, setStatusEditing] = useState<MachineStatus | null>(null);
  const [thresholdFormKey, setThresholdFormKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ name: "", brand: "", type: "", entryDate: today() });
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [maintenanceOpen, setMaintenanceOpen] = useState(false);
  const [maintenanceForm, setMaintenanceForm] = useState<MaintenanceForm>(() => emptyMaintenance());
  const [maintenanceError, setMaintenanceError] = useState<string | null>(null);
  const [savingMaintenance, setSavingMaintenance] = useState(false);
  const maintenanceVisible = canRegisterMaintenance(role);
  const maintenanceMachine = machines.find(machine => machine.id === maintenanceForm.machineId);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setHistoryError(null);
    setAlertError(null);
    setThresholdError(null);
    setReportError(null);
    try {
      // Read the persisted session (as on the dashboard) before issuing privileged requests.
      const currentRole = getStoredUser()?.role ?? null;
      const canViewReport = currentRole === "ADMIN" || currentRole === "SUPERVISOR";
      setRole(currentRole);
      const [machineResult, activityResult, usageResult, taskResult, alertResult, thresholdResult, reportResult] = await Promise.allSettled([
        apiGet<MachineDTO[]>("/machines"),
        listMachineActivities(),
        listMachineUsages(),
        listTasks(),
        listMachineAlerts(),
        currentRole === "ADMIN" || currentRole === "SUPERVISOR" ? listMaintenanceThresholds() : Promise.resolve([]),
        canViewReport ? getConsolidatedMachineReport() : Promise.resolve(null),
      ]);
      if (machineResult.status === "fulfilled") setMachines(machineResult.value);
      if (activityResult.status === "fulfilled") setActivities(activityResult.value);
      if (usageResult.status === "fulfilled") setUsages(usageResult.value);
      if (taskResult.status === "fulfilled") setTasks(taskResult.value);
      if (alertResult.status === "fulfilled") setAlerts(alertResult.value);
      else setAlertError(describeError(alertResult.reason));
      if (thresholdResult.status === "fulfilled") setThresholds(thresholdResult.value);
      else setThresholdError(describeError(thresholdResult.reason));
      if (reportResult.status === "fulfilled") setReport(reportResult.value);
      else {
        setReport(null);
        setReportError(describeError(reportResult.reason));
      }
      const coreFailure = [machineResult, activityResult, usageResult, taskResult].find(result => result.status === "rejected");
      if (coreFailure?.status === "rejected") setLoadError(describeError(coreFailure.reason));
      const historyFailure = [machineResult, activityResult, usageResult, taskResult].find(result => result.status === "rejected");
      if (historyFailure?.status === "rejected") setHistoryError(describeError(historyFailure.reason));
    } catch (err) {
      setLoadError(describeError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Defer the initial refresh so the effect does not synchronously update render state.
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    return () => { active = false; };
  }, [load]);

  const summaries = useMemo(
    () => machines.map((m) => summarize(m, activities, usages)),
    [machines, activities, usages],
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("es");
    return query ? summaries.filter(({ machine }) =>
      `${machine.name} ${machine.type ?? ""}`.toLocaleLowerCase("es").includes(query)) : summaries;
  }, [summaries, search]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibleRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const selectedSummary = summaries.find(({ machine }) => machine.id === selectedMachineId);
  const selectedCounter = alerts.find(alert => alert.id === selectedMachineId);
  const selectedLimits = selectedCounter ? alertLimits(selectedCounter) : [];
  const columns: DataTableColumn<MachineSummary>[] = [
    { key: "name", header: "Nombre", render: ({ machine }) => <span className="font-semibold text-ink">{machine.name}</span> },
    { key: "type", header: "Tipo", render: ({ machine }) => machine.type || "Sin tipo" },
    { key: "status", header: "Estado", render: ({ machine }) => <Badge tone={STATUS_TONE[machine.status]}>{MACHINE_STATUS_LABELS[machine.status]}</Badge> },
    { key: "hours", header: "Horas acumuladas", align: "right", render: ({ usageHours }) => `${fmtNumber(usageHours)} h` },
    { key: "hectares", header: "Hectáreas", align: "right", render: ({ hectares }) => `${fmtNumber(hectares)} ha` },
    { key: "lastUse", header: "Último uso", render: ({ machine }) => formatCalendarDay(latestDate(usages.filter(usage => usage.machineId === machine.id && usage.workDate).map(usage => usage.workDate!))) },
    { key: "alert", header: "Mantenimiento", render: ({ machine }) => alerts.some(alert => alert.id === machine.id && alert.due)
      ? <Badge tone="wheat">Alerta</Badge> : "—" },
  ];

  const filteredUsages = usages.filter(usage =>
    (!taskFilter || usage.taskId === taskFilter) &&
    (!machineFilter || usage.machineId === machineFilter) &&
    (!dateFrom || (usage.workDate !== null && usage.workDate.slice(0, 10) >= dateFrom)) &&
    (!dateTo || (usage.workDate !== null && usage.workDate.slice(0, 10) <= dateTo)),
  );
  const usagePageCount = Math.max(1, Math.ceil(filteredUsages.length / PAGE_SIZE));
  const currentUsagePage = Math.min(usagePage, usagePageCount);
  const visibleUsages = filteredUsages.slice((currentUsagePage - 1) * PAGE_SIZE, currentUsagePage * PAGE_SIZE);
  const historyRows: HistoryRow[] = [
    ...usages.map(record => ({ kind: "usage" as const, record, machineId: record.machineId, date: record.workDate || record.createdAt })),
    ...activities.map(record => ({ kind: "activity" as const, record, machineId: record.machineId, date: record.date })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const filteredHistory = historyRows.filter(row =>
    (!historyMachine || row.machineId === historyMachine) &&
    (!historyFrom || row.date.slice(0, 10) >= historyFrom) &&
    (!historyTo || row.date.slice(0, 10) <= historyTo));
  const historyPageCount = Math.max(1, Math.ceil(filteredHistory.length / PAGE_SIZE));
  const currentHistoryPage = Math.min(historyPage, historyPageCount);
  const visibleHistory = filteredHistory.slice((currentHistoryPage - 1) * PAGE_SIZE, currentHistoryPage * PAGE_SIZE);
  const hasHistoryFilters = !!(historyMachine || historyFrom || historyTo);
  const resetHistoryFilters = () => {
    setHistoryMachine("");
    setHistoryFrom("");
    setHistoryTo("");
    setHistoryPage(1);
  };
  const actionableAlerts = alerts.filter(alert => alertLimits(alert).length > 0);
  const alertPage = usePagination(actionableAlerts);
  const hasUsageFilters = !!(taskFilter || machineFilter || dateFrom || dateTo);
  const resetUsageFilters = () => {
    setTaskFilter("");
    setMachineFilter("");
    setDateFrom("");
    setDateTo("");
    setUsagePage(1);
  };

  // Legacy fuel movements without a direction are income, as in the old total.
  const fuelActivities = activities.filter(activity => activity.type === "COMBUSTIBLE" && typeof activity.liters === "number");
  const fuelMachineIds = [...new Set([...machines.map(machine => machine.id), ...fuelActivities.map(activity => activity.machineId)])];
  const fuelRows = fuelMachineIds.map(machineId => {
    const own = fuelActivities.filter(activity => activity.machineId === machineId);
    return {
      machineId,
      name: machines.find(machine => machine.id === machineId)?.name || machineId,
      income: own.filter(activity => activity.fuelMovement !== "CONSUMPTION").reduce((sum, activity) => sum + activity.liters!, 0),
      consumption: own.filter(activity => activity.fuelMovement === "CONSUMPTION").reduce((sum, activity) => sum + activity.liters!, 0),
    };
  });
  const fuelTotals = fuelRows.reduce((total, row) => ({
    income: total.income + row.income,
    consumption: total.consumption + row.consumption,
  }), { income: 0, consumption: 0 });
  const fuelPage = usePagination(fuelRows);

  const openModal = () => {
    setForm({ name: "", brand: "", type: "", entryDate: today() });
    setFormError(null);
    setModalOpen(true);
  };

  const submitMachine = async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (submitting) return;

      if (!form.name.trim()) {
        setFormError("Ingresá el nombre de la máquina.");
        return;
      }
      if (!form.brand.trim()) {
        setFormError("Ingresá la marca.");
        return;
      }
      if (!form.entryDate) {
        setFormError("Indicá la fecha de ingreso.");
        return;
      }

      setSubmitting(true);
      setFormError(null);
      try {
        await createMachine({
          name: form.name.trim(),
          brand: form.brand.trim(),
          type: form.type.trim() || null,
          entryDate: form.entryDate,
        });
        success("Máquina registrada.", "Maquinaria");
        setModalOpen(false);
        await load();
      } catch (err) {
        const message = describeError(err);
        setFormError(message);
        toastError(message, "No se pudo registrar");
      } finally {
        setSubmitting(false);
      }
  };

  const openMaintenance = (machineId?: string) => {
    setSelectedMachineId(null);
    setTypeEditing(null);
    setStatusEditing(null);
    setMaintenanceForm(emptyMaintenance(machineId));
    setMaintenanceError(null);
    setMaintenanceOpen(true);
  };

  const submitMaintenance = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (savingMaintenance || !canRegisterMaintenance(getStoredUser()?.role)) return;
    const request = maintenanceRequest(maintenanceForm, today());
    if (!request.body) {
      setMaintenanceError(request.error);
      return;
    }
    setSavingMaintenance(true);
    setMaintenanceError(null);
    try {
      await createMachineActivity(request.body);
      success(`${MACHINE_ACTIVITY_TYPE_LABELS[request.body.type]} registrado.`, "Maquinaria");
      setMaintenanceOpen(false);
      const status = maintenanceMachine && machineStatusChange(maintenanceForm, maintenanceMachine.status);
      if (status) {
        // The record is already stored: a failure here must not invite to send it again.
        try {
          await updateMachine(request.body.machineId, { status });
        } catch (err) {
          toastError(`${describeError(err)} El mantenimiento quedó registrado: cambiá el estado desde el detalle de la máquina.`, "No se pudo cambiar el estado");
        }
      }
      await load();
    } catch (err) {
      const message = describeError(err);
      setMaintenanceError(message);
      toastError(message, "No se pudo registrar");
    } finally {
      setSavingMaintenance(false);
    }
  };

  const saveThreshold = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canManageFleet(getStoredUser()?.role)) return;
    const machineType = thresholdForm.machineType.trim();
    const hours = thresholdForm.hoursLimit.trim();
    const hectares = thresholdForm.hectaresLimit.trim();
    if (!machineType || (!hours && !hectares) ||
        (hours && (!Number.isFinite(Number(hours)) || Number(hours) <= 0)) ||
        (hectares && (!Number.isFinite(Number(hectares)) || Number(hectares) <= 0))) {
      toastError("Indicá un tipo y al menos un límite positivo.", "Umbrales");
      return;
    }
    setSavingThreshold(true);
    try {
      await saveMaintenanceThreshold(machineType, {
        ...(hours ? { hoursLimit: Number(hours) } : {}),
        ...(hectares ? { hectaresLimit: Number(hectares) } : {}),
      });
      success("Umbral guardado.", "Mantenimiento");
      setThresholdForm({ machineType: "", hoursLimit: "", hectaresLimit: "" });
      await load();
    } catch (err) { toastError(describeError(err), "No se pudo guardar el umbral"); }
    finally { setSavingThreshold(false); }
  };

  const removeThreshold = async (machineType: string) => {
    if (!canManageFleet(getStoredUser()?.role)) return;
    try {
      await deleteMaintenanceThreshold(machineType);
      success("Umbral eliminado.", "Mantenimiento");
      await load();
    } catch (err) { toastError(describeError(err), "No se pudo eliminar el umbral"); }
  };

  const saveType = async (machineId: string) => {
    if (!["ADMIN", "SUPERVISOR"].includes(getStoredUser()?.role || "")) return;
    try {
      await updateMachine(machineId, { type: typeValue.trim() || null });
      setTypeEditing(null);
      success("Tipo actualizado.", "Maquinaria");
      await load();
    } catch (err) { toastError(describeError(err), "No se pudo actualizar el tipo"); }
  };

  const saveStatus = async (machineId: string) => {
    if (!statusEditing || !canRegisterMaintenance(getStoredUser()?.role)) return;
    try {
      await updateMachine(machineId, { status: statusEditing });
      setStatusEditing(null);
      success("Estado actualizado.", "Maquinaria");
      await load();
    } catch (err) { toastError(describeError(err), "No se pudo actualizar el estado"); }
  };

  const taskLabel = (taskId: string) => {
    const task = tasks.find(t => t.id === taskId);
    return task ? `${task.laborTypeName || "Tarea"} · ${task.lotName || task.lotId} (${taskId.slice(0, 8)})` : `Tarea ${taskId}`;
  };
  const usageColumns: DataTableColumn<MachineUsageDTO>[] = [
    { key: "task", header: "Tarea", render: usage => <>
      <span className="font-semibold text-ink">{taskLabel(usage.taskId)}</span>
      <span className="block text-xs text-ink-soft">Observaciones: {usage.observations || "Sin observaciones"}</span>
    </> },
    { key: "machine", header: "Máquina", render: usage => machines.find(machine => machine.id === usage.machineId)?.name || usage.machineId },
    { key: "operator", header: "Operario", render: usage => {
      const operators = tasks.find(task => task.id === usage.taskId)?.operators;
      return operators?.length ? operators.map(operator => operator.name || "Sin nombre").join(", ") : "No asignado";
    } },
    { key: "hours", header: "Horas", align: "right", render: usage => `${fmtNumber(usage.usageHours ?? 0)} h` },
    { key: "hectares", header: "Hectáreas", align: "right", render: usage => `${fmtNumber(usage.hectares ?? 0)} ha` },
    { key: "date", header: "Fecha", render: usage => usage.workDate ? formatCalendarDay(usage.workDate) : "Sin fecha registrada" },
  ];
  const alertColumns: DataTableColumn<MachineAlertDTO>[] = [
    { key: "machine", header: "Máquina", render: alert => <span className="font-semibold text-ink">{alert.name}</span> },
    { key: "type", header: "Tipo", render: alert => alert.type || "Sin tipo" },
    { key: "limits", header: "Límite y margen restante", render: alert => <div className="space-y-1">
      {alertLimits(alert).map(({ label, used, limit, unit }) => <p key={label}>
        <Badge tone={used >= limit ? "earth" : "wheat"}>{used >= limit ? "Alcanzado" : "Próximo"}</Badge>
        {` ${label}: ${fmtNumber(used)} / ${fmtNumber(limit)} ${unit} · ${used >= limit ? `excedido por ${fmtNumber(used - limit)} ${unit}` : `restan ${fmtNumber(limit - used)} ${unit}`}`}
      </p>)}
    </div> },
  ];
  const historyColumns: DataTableColumn<HistoryRow>[] = [
    // A usage with a workDate is a calendar day; activities and createdAt are instants.
    { key: "date", header: "Fecha", render: row => row.kind === "usage" && row.record.workDate ? formatCalendarDay(row.record.workDate) : fmtDate(row.date) },
    { key: "machine", header: "Máquina", render: row => machines.find(machine => machine.id === row.machineId)?.name || row.machineId },
    { key: "event", header: "Registro", render: row => row.kind === "usage" ? "Uso por tarea" : MACHINE_ACTIVITY_TYPE_LABELS[row.record.type] },
    { key: "detail", header: "Detalle", render: row => <>
      <span>{row.kind === "usage" ? taskLabel(row.record.taskId) : [
        row.record.usageHours != null ? `${fmtNumber(row.record.usageHours)} h` : null,
        row.record.hectares != null ? `${fmtNumber(row.record.hectares)} ha` : null,
        row.record.liters != null ? fmtLiters(row.record.liters) : null,
        row.record.spareParts,
        row.record.cost != null ? `Costo: $ ${fmtNumber(row.record.cost)}` : null,
      ].filter(Boolean).join(" · ") || "—"}</span>
      {row.record.observations && <span className="block text-xs text-ink-soft">{row.record.observations}</span>}
    </> },
  ];
  const fuelColumns: DataTableColumn<(typeof fuelRows)[number]>[] = [
    { key: "machine", header: "Máquina", render: row => row.name },
    { key: "income", header: "Ingresos", align: "right", render: row => fmtLiters(row.income) },
    { key: "consumption", header: "Consumo", align: "right", render: row => fmtLiters(row.consumption) },
  ];

  return (
    <DashboardLayout
      title="Maquinaria"
      sidebarItems={navItems}
      breadcrumb="Flota, combustible y mantenimiento"
    >
      <section className="op-plate mb-5 flex flex-wrap items-end justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <p className="op-label">Flota, combustible y mantenimiento</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink">Maquinaria</h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-soft">
            Control de la flota con combustible y mantenimiento por actividad, y uso acumulado por
            tarea.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="text-right">
            {loading ? (
              <div className="skeleton ml-auto h-8 w-14" aria-hidden="true" />
            ) : (
              <p className="op-num text-3xl font-bold leading-none text-ink">
                {machines.length}
              </p>
            )}
            <p className="op-label mt-1">Máquinas</p>
          </div>
          {maintenanceVisible && <Button variant="secondary" disabled={machines.length === 0} onClick={() => openMaintenance()}>
            Registrar mantenimiento
          </Button>}
          <button type="button" onClick={openModal} className="op-btn op-btn--primary">
            <PlusIcon className="h-4 w-4" />
            Registrar máquina
          </button>
        </div>
      </section>

      {tabs.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-1" role="tablist" aria-label="Secciones de Maquinaria">
          {tabs.map(tab => (
            <TabButton key={tab.id} active={tab.id === active} onClick={() => setSelected(tab.id)}>
              {tab.label}
            </TabButton>
          ))}
        </div>
      )}

      {loadError && active !== "historial" && active !== "consolidacion" && (
        <Alert tone="error" title="No se pudieron cargar los datos de maquinaria y uso" className="mb-5">
          <div className="flex flex-wrap items-center gap-3">
            <span>{loadError}</span>
            <Button variant="secondary" onClick={() => void load()}>Reintentar</Button>
          </div>
        </Alert>
      )}

      {active === "maquinas" && !loadError && (
        <Card className="overflow-hidden p-5">
          {!loading && summaries.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <TextField
                label="Buscar por nombre o tipo"
                value={search}
                onChange={event => { setSearch(event.target.value); setPage(1); }}
                placeholder="Buscar máquinas…"
              />
              <span className="text-sm text-ink-soft">{filtered.length} {filtered.length === 1 ? "máquina" : "máquinas"}</span>
            </div>
          )}
          <DataTable
            columns={columns}
            data={visibleRows}
            rowKey={row => row.machine.id}
            onRowClick={row => setSelectedMachineId(row.machine.id)}
            loading={loading}
            emptyState={<EmptyState
              icon={<MachineIcon />}
              title={summaries.length === 0 ? "Todavía no hay máquinas" : "Sin resultados para la búsqueda"}
              subtitle={summaries.length === 0
                ? "Registrá la primera máquina para empezar a seguir combustible y mantenimiento."
                : "Probá con otro nombre o tipo de máquina."}
            />}
          />
          {!loading && filtered.length > PAGE_SIZE && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-soft">
              <span>Mostrando {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} de {filtered.length}</span>
              <div className="flex items-center gap-3">
                <Button variant="secondary" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Anterior</Button>
                <span>Página {currentPage} de {pageCount}</span>
                <Button variant="secondary" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Siguiente</Button>
              </div>
            </div>
          )}
        </Card>
      )}
      {active === "uso" && !loadError && (
        <div className="space-y-5">
          <Card className="overflow-hidden p-5">
            <h2 className="font-display text-lg font-semibold">Uso por tarea</h2>
            <p className="mb-4 text-sm text-ink-soft">Cada registro aporta a las horas y hectáreas acumuladas de su máquina. Los operarios corresponden a la tarea.</p>
            {!loading && usages.length > 0 && <div className="mb-4 flex flex-wrap items-end gap-3">
              <SelectField label="Tarea" value={taskFilter} options={[
                { value: "", label: "Todas las tareas" },
                ...[...new Set(usages.map(usage => usage.taskId))].map(id => ({ value: id, label: taskLabel(id) })),
              ]} onChange={event => { setTaskFilter(event.target.value); setUsagePage(1); }} />
              <SelectField label="Máquina" value={machineFilter} options={[
                { value: "", label: "Todas las máquinas" },
                ...[...new Set(usages.map(usage => usage.machineId))].map(id => ({ value: id, label: machines.find(machine => machine.id === id)?.name || id })),
              ]} onChange={event => { setMachineFilter(event.target.value); setUsagePage(1); }} />
              <TextField label="Desde" type="date" value={dateFrom} max={dateTo || undefined} onChange={event => { setDateFrom(event.target.value); setUsagePage(1); }} />
              <TextField label="Hasta" type="date" value={dateTo} min={dateFrom || undefined} onChange={event => { setDateTo(event.target.value); setUsagePage(1); }} />
              {hasUsageFilters && <Button variant="secondary" onClick={resetUsageFilters}>Limpiar filtros</Button>}
            </div>}
            <DataTable
              columns={usageColumns}
              data={visibleUsages}
              rowKey={usage => usage.id}
              loading={loading}
              emptyState={<EmptyState icon={<MachineIcon />}
                title={usages.length === 0 ? "No hay uso registrado" : "Sin resultados para los filtros"}
                subtitle={usages.length === 0
                  ? "Todavía no hay usos vinculados a tareas."
                  : "Probá con otra tarea, máquina o rango de fechas, o limpiá los filtros."} />}
            />
            {!loading && filteredUsages.length > PAGE_SIZE && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-soft">
                <span>Mostrando {(currentUsagePage - 1) * PAGE_SIZE + 1}–{Math.min(currentUsagePage * PAGE_SIZE, filteredUsages.length)} de {filteredUsages.length}</span>
                <div className="flex items-center gap-3">
                  <Button variant="secondary" disabled={currentUsagePage === 1} onClick={() => setUsagePage(currentUsagePage - 1)}>Anterior</Button>
                  <span>Página {currentUsagePage} de {usagePageCount}</span>
                  <Button variant="secondary" disabled={currentUsagePage === usagePageCount} onClick={() => setUsagePage(currentUsagePage + 1)}>Siguiente</Button>
                </div>
              </div>
            )}
          </Card>
          <Card className="overflow-hidden p-5">
            <h2 className="font-display text-lg font-semibold">Combustible</h2>
            <p className="mb-4 text-sm text-ink-soft">Ingresos y consumo registrados por máquina. El detalle por comprobante y costo se consulta en Insumos.</p>
            {!loading && fuelActivities.length === 0
              ? <EmptyState icon={<MachineIcon />} title="No hay combustible registrado" subtitle="Todavía no hay movimientos de combustible para esta firma." />
              : <><DataTable columns={fuelColumns} data={fuelPage.rows} rowKey={row => row.machineId} loading={loading} /><Pager {...fuelPage} loading={loading} /></>}
            {!loading && fuelActivities.length > 0 && <div className="mt-4 flex flex-wrap justify-end gap-5 border-t border-agro-border pt-4 text-sm font-semibold text-ink">
              <span>Total ingresos: {fmtLiters(fuelTotals.income)}</span>
              <span>Total consumo: {fmtLiters(fuelTotals.consumption)}</span>
            </div>}
          </Card>
        </div>
      )}
      {active === "historial" && (
        <div className="space-y-5">
          <Card className="overflow-hidden">
            <CardHeader title="Alertas de mantenimiento" subtitle="Uso desde el último mantenimiento: límites alcanzados o a menos del 10 % de su valor." />
            <div className="p-5">
              {alertError ? <Alert tone="error" title="No se pudieron cargar las alertas">
                <div className="flex flex-wrap items-center gap-3"><span>{alertError}</span><Button variant="secondary" onClick={() => void load()}>Reintentar</Button></div>
              </Alert> : <><DataTable columns={alertColumns} data={alertPage.rows} rowKey={alert => alert.id} loading={loading}
                emptyState={<EmptyState icon={<MachineIcon />} title="Sin alertas de mantenimiento" subtitle={alerts.every(alert => alert.hoursLimit === null && alert.hectaresLimit === null)
                  ? "No hay límites configurados para las máquinas de esta firma."
                  : "Ninguna máquina alcanzó ni está próxima a sus límites configurados."} />} /><Pager {...alertPage} loading={loading} /></>}
            </div>
          </Card>
          <Card className="overflow-hidden">
            <CardHeader title="Historial de uso" subtitle="Registros de uso por tarea y actividad de máquinas, en orden cronológico." />
            <div className="p-5">
              {historyError ? <Alert tone="error" title="No se pudo cargar el historial">
                <div className="flex flex-wrap items-center gap-3"><span>{historyError}</span><Button variant="secondary" onClick={() => void load()}>Reintentar</Button></div>
              </Alert> : <>
                {!loading && historyRows.length > 0 && <div className="mb-4 flex flex-wrap items-end gap-3">
                  <SelectField label="Máquina" value={historyMachine} options={[
                    { value: "", label: "Todas las máquinas" },
                    ...[...new Set(historyRows.map(row => row.machineId))].map(id => ({ value: id, label: machines.find(machine => machine.id === id)?.name || id })),
                  ]} onChange={event => { setHistoryMachine(event.target.value); setHistoryPage(1); }} />
                  <TextField label="Desde" type="date" value={historyFrom} max={historyTo || undefined} onChange={event => { setHistoryFrom(event.target.value); setHistoryPage(1); }} />
                  <TextField label="Hasta" type="date" value={historyTo} min={historyFrom || undefined} onChange={event => { setHistoryTo(event.target.value); setHistoryPage(1); }} />
                  {hasHistoryFilters && <Button variant="secondary" onClick={resetHistoryFilters}>Limpiar filtros</Button>}
                </div>}
                <DataTable columns={historyColumns} data={visibleHistory} rowKey={row => `${row.kind}-${row.record.id}`} loading={loading}
                  emptyState={<EmptyState icon={<MachineIcon />} title={historyRows.length === 0 ? "No hay historial registrado" : "Sin resultados para los filtros"}
                    subtitle={historyRows.length === 0 ? "Todavía no hay usos ni actividades registrados." : "Probá con otra máquina o rango de fechas, o limpiá los filtros."} />} />
                {!loading && filteredHistory.length > PAGE_SIZE && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-soft">
                  <span>Mostrando {(currentHistoryPage - 1) * PAGE_SIZE + 1}–{Math.min(currentHistoryPage * PAGE_SIZE, filteredHistory.length)} de {filteredHistory.length}</span>
                  <div className="flex items-center gap-3">
                    <Button variant="secondary" disabled={currentHistoryPage === 1} onClick={() => setHistoryPage(currentHistoryPage - 1)}>Anterior</Button>
                    <span>Página {currentHistoryPage} de {historyPageCount}</span>
                    <Button variant="secondary" disabled={currentHistoryPage === historyPageCount} onClick={() => setHistoryPage(currentHistoryPage + 1)}>Siguiente</Button>
                  </div>
                </div>}
              </>}
            </div>
          </Card>
          {(role === "ADMIN" || role === "SUPERVISOR") && <Card className="overflow-hidden">
            <CardHeader title="Configuración · Umbrales por tipo de máquina" subtitle={adminVisible
              ? "Indicá al menos un límite positivo; cada tipo tiene su propia configuración."
              : "Consulta de umbrales. Solo ADMIN puede crear, editar o eliminar límites."} />
            <div className="p-5">
              {thresholdError ? <Alert tone="error" title="No se pudieron cargar los umbrales">
                <div className="flex flex-wrap items-center gap-3"><span>{thresholdError}</span><Button variant="secondary" onClick={() => void load()}>Reintentar</Button></div>
              </Alert> : loading ? <p className="text-sm text-ink-soft" role="status">Cargando umbrales…</p> : <>
                {adminVisible && <form onSubmit={saveThreshold} className="flex flex-wrap items-end gap-3">
                  <MachineTypeSelect key={thresholdFormKey} required label="Tipo de máquina" value={thresholdForm.machineType} onChange={value => setThresholdForm(f => ({ ...f, machineType: value }))} options={typeOptions} disabled={savingThreshold} />
                  <TextField label="Límite de horas" type="number" value={thresholdForm.hoursLimit} onChange={e => setThresholdForm(f => ({ ...f, hoursLimit: e.target.value }))} disabled={savingThreshold} />
                  <TextField label="Límite de hectáreas" type="number" value={thresholdForm.hectaresLimit} onChange={e => setThresholdForm(f => ({ ...f, hectaresLimit: e.target.value }))} disabled={savingThreshold} />
                  <Button type="submit" disabled={savingThreshold}>{savingThreshold ? "Guardando…" : "Guardar umbral"}</Button>
                </form>}
                {thresholds.length === 0 ? <EmptyState icon={<MachineIcon />} title="Sin umbrales configurados" subtitle="Todavía no hay límites de mantenimiento para esta firma." /> :
                  <ul className="mt-4 space-y-2">{thresholds.map(threshold => <li key={threshold.machineType} className="flex flex-wrap items-center justify-between gap-2 border-b border-agro-border pb-2 text-sm">
                    <span><strong>{threshold.machineType}</strong> · {threshold.hoursLimit === null ? "Sin límite de horas" : `${fmtNumber(threshold.hoursLimit)} h`} · {threshold.hectaresLimit === null ? "Sin límite de hectáreas" : `${fmtNumber(threshold.hectaresLimit)} ha`}</span>
                    {adminVisible && <span className="flex gap-2"><Button variant="secondary" onClick={() => { setThresholdForm({ machineType: threshold.machineType, hoursLimit: threshold.hoursLimit?.toString() || "", hectaresLimit: threshold.hectaresLimit?.toString() || "" }); setThresholdFormKey((k) => k + 1); }}>Editar</Button>
                      <Button variant="secondary" onClick={() => void removeThreshold(threshold.machineType)}>Eliminar</Button></span>}
                  </li>)}</ul>}
              </>}
            </div>
          </Card>}
        </div>
      )}
      {active === "consolidacion" && (role === "ADMIN" || role === "SUPERVISOR") && (
        <Card className="overflow-hidden p-5">
          <h2 className="font-display text-lg font-semibold">Consolidado por firma</h2>
          {reportError ? <Alert tone="error" title="No se pudo cargar el consolidado" className="mt-4">
            <div className="flex flex-wrap items-center gap-3"><span>{reportError}</span><Button variant="secondary" onClick={() => void load()}>Reintentar</Button></div>
          </Alert> : loading ? <p className="mt-3 text-sm text-ink-soft" role="status">Cargando consolidado…</p> : report && (
            report.rows.length === 0 ? <p className="mt-3 text-sm text-ink-soft">No hay registros para el período.</p> :
              <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm">
                <thead><tr className="border-b border-agro-border"><th className="p-2">Firma</th><th className="p-2">Comprado</th><th className="p-2">Consumido</th><th className="p-2">Saldo</th><th className="p-2">Horas</th><th className="p-2">Hectáreas</th><th className="p-2">Mantenimiento preventivo</th><th className="p-2">Mantenimiento correctivo</th></tr></thead>
                <tbody>{report.rows.map(row => <tr key={row.companyId} className="border-b border-agro-border"><th className="p-2">{row.companyName}</th>{metricCells(row)}</tr>)}</tbody>
                <tfoot><tr className="font-semibold"><th className="p-2">Total</th>{metricCells(report.totals)}</tr></tfoot>
              </table></div>
          )}
        </Card>
      )}

      <Drawer
        open={!!selectedSummary}
        onClose={() => { setSelectedMachineId(null); setTypeEditing(null); setStatusEditing(null); }}
        title={selectedSummary?.machine.name ?? "Detalle de máquina"}
        subtitle={selectedSummary ? `${selectedSummary.machine.brand ?? "Sin marca"} · ${selectedSummary.machine.type || "Sin tipo"}` : undefined}
      >
        {selectedSummary && (
          <div className="space-y-5 p-5">
            <Badge tone={STATUS_TONE[selectedSummary.machine.status]}>{MACHINE_STATUS_LABELS[selectedSummary.machine.status]}</Badge>
            <div>
              <p className="op-label mb-2">Actividad registrada</p>
              {selectedSummary.activityCount === 0
                ? <p className="text-sm text-ink-soft">Sin actividades cargadas para esta máquina.</p>
                : <StatRow label={`${selectedSummary.activityCount} ${selectedSummary.activityCount === 1 ? "actividad" : "actividades"}`} value={`Última: ${fmtDate(selectedSummary.lastActivityAt)}`} />}
            </div>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-agro-border bg-agro-border">
              {[
                { k: "Total de horas", v: selectedSummary.usageHours > 0 ? `${fmtNumber(selectedSummary.usageHours)} h` : "Sin registros" },
                { k: "Total de hectáreas", v: selectedSummary.hectares > 0 ? `${fmtNumber(selectedSummary.hectares)} ha` : "Sin registros" },
                { k: "Horas desde el último service", v: counterText(selectedCounter?.hoursSinceService, selectedCounter?.hoursLimit, "h") },
                { k: "Hectáreas desde el último service", v: counterText(selectedCounter?.hectaresSinceService, selectedCounter?.hectaresLimit, "ha") },
                { k: "Último service", v: selectedSummary.lastServiceAt ? fmtDate(selectedSummary.lastServiceAt) : "Sin mantenimientos preventivos" },
              ].map(detail => (
                <div key={detail.k} className="bg-card p-4 last:odd:col-span-2">
                  <p className="op-label">{detail.k}</p>
                  <p className="op-num text-sm font-semibold text-ink">{detail.v}</p>
                </div>
              ))}
            </div>
            {selectedLimits.length > 0 && (
              <Alert tone="warning" title="Alerta de mantenimiento">
                {selectedLimits.map(({ label, used, limit, unit }) =>
                  `${label}: ${fmtNumber(used)} de ${fmtNumber(limit)} ${unit} (${used >= limit ? "alcanzado" : "próximo"})`).join(" · ")}
              </Alert>
            )}
            {maintenanceVisible && <Button variant="secondary" onClick={() => openMaintenance(selectedSummary.machine.id)}>Registrar mantenimiento</Button>}
            {maintenanceVisible && (
              <div className="border-t border-agro-border pt-4">
                <p className="op-label mb-2">Estado de la máquina</p>
                {statusEditing ? (
                  <div className="flex flex-wrap items-end gap-2">
                    <SelectField label="Estado" value={statusEditing} options={STATUS_OPTIONS} onChange={e => setStatusEditing(e.target.value as MachineStatus)} />
                    <Button onClick={() => void saveStatus(selectedSummary.machine.id)}>Guardar estado</Button>
                    <Button variant="secondary" onClick={() => setStatusEditing(null)}>Cancelar</Button>
                  </div>
                ) : <Button variant="secondary" onClick={() => setStatusEditing(selectedSummary.machine.status)}>Cambiar estado</Button>}
              </div>
            )}
            {(["ADMIN", "SUPERVISOR"].includes(role ?? "")) && (
              <div className="border-t border-agro-border pt-4">
                <p className="op-label mb-2">Tipo de máquina</p>
                {typeEditing === selectedSummary.machine.id ? (
                  <div className="flex flex-wrap items-end gap-2">
                    <MachineTypeSelect key={selectedSummary.machine.id} ariaLabel={`Tipo de ${selectedSummary.machine.name}`} value={typeValue} onChange={setTypeValue} options={typeOptions} allowEmpty />
                    <Button onClick={() => void saveType(selectedSummary.machine.id)}>Guardar tipo</Button>
                    <Button variant="secondary" onClick={() => setTypeEditing(null)}>Cancelar</Button>
                  </div>
                ) : <Button variant="secondary" onClick={() => { setTypeEditing(selectedSummary.machine.id); setTypeValue(selectedSummary.machine.type || ""); }}>Editar tipo</Button>}
              </div>
            )}
          </div>
        )}
      </Drawer>

      <Modal
        open={maintenanceOpen}
        onClose={() => (savingMaintenance ? undefined : setMaintenanceOpen(false))}
        title="Registrar mantenimiento"
        subtitle="El preventivo reinicia el contador de horas y hectáreas de la máquina. El correctivo, que arregla una rotura, no lo modifica."
      >
        <form className="space-y-4" onSubmit={submitMaintenance} noValidate>
          <SelectField
            label="Máquina"
            required
            value={maintenanceForm.machineId}
            options={[{ value: "", label: "Elegí una máquina" }, ...machines.map(machine => ({ value: machine.id, label: machine.name }))]}
            onChange={e => setMaintenanceForm(f => ({ ...f, machineId: e.target.value, machineStatus: "" }))}
            disabled={savingMaintenance}
          />
          <SelectField
            label="Tipo de mantenimiento"
            required
            value={maintenanceForm.type}
            options={(["MANTENIMIENTO", "REPARACION"] as const).map(value => ({ value, label: MACHINE_ACTIVITY_TYPE_LABELS[value] }))}
            onChange={e => setMaintenanceForm(f => ({ ...f, type: e.target.value as MaintenanceForm["type"] }))}
            disabled={savingMaintenance}
          />
          <TextField
            label="Fecha"
            type="date"
            required
            max={today()}
            value={maintenanceForm.date}
            onChange={e => setMaintenanceForm(f => ({ ...f, date: e.target.value }))}
            disabled={savingMaintenance}
          />
          <TextField
            label="Costo ($)"
            type="number"
            min="0"
            step="any"
            required
            value={maintenanceForm.cost}
            onChange={e => setMaintenanceForm(f => ({ ...f, cost: e.target.value }))}
            disabled={savingMaintenance}
          />
          <TextField
            label="Repuestos o trabajo realizado"
            required
            value={maintenanceForm.spareParts}
            onChange={e => setMaintenanceForm(f => ({ ...f, spareParts: e.target.value }))}
            placeholder="Ej: Filtros y aceite"
            disabled={savingMaintenance}
          />
          <TextareaField
            label="Observaciones"
            value={maintenanceForm.observations}
            onChange={e => setMaintenanceForm(f => ({ ...f, observations: e.target.value }))}
            disabled={savingMaintenance}
          />

          {maintenanceForm.type === "REPARACION" && maintenanceMachine && (
            <SelectField
              label="Cómo queda la máquina"
              value={maintenanceForm.machineStatus || maintenanceMachine.status}
              options={STATUS_OPTIONS}
              onChange={e => setMaintenanceForm(f => ({ ...f, machineStatus: e.target.value as MachineStatus }))}
              disabled={savingMaintenance}
            />
          )}

          {maintenanceError && <Alert tone="error">{maintenanceError}</Alert>}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={() => setMaintenanceOpen(false)} disabled={savingMaintenance}>
              Cancelar
            </Button>
            <Button type="submit" disabled={savingMaintenance}>
              {savingMaintenance ? "Registrando…" : "Registrar"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={modalOpen}
        onClose={() => (submitting ? undefined : setModalOpen(false))}
        title="Registrar máquina"
        subtitle="El alta queda asociada a la firma de tu sesión."
      >
        <form className="space-y-4" onSubmit={submitMachine}>
          <TextField
            label="Nombre"
            required
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="Ej: Tractor John Deere 6110"
            disabled={submitting}
          />
          <TextField
            label="Marca"
            required
            value={form.brand}
            onChange={(e) => setForm((f) => ({ ...f, brand: e.target.value }))}
            placeholder="Ej: John Deere"
            disabled={submitting}
          />
          <MachineTypeSelect
            label="Tipo de máquina"
            value={form.type}
            onChange={(value) => setForm((f) => ({ ...f, type: value }))}
            options={typeOptions}
            allowEmpty
            disabled={submitting}
          />
          <TextField
            label="Fecha de ingreso"
            type="date"
            required
            value={form.entryDate}
            onChange={(e) => setForm((f) => ({ ...f, entryDate: e.target.value }))}
            disabled={submitting}
          />
          <SelectField
            label="Estado"
            value="ACTIVA"
            options={[{ value: "ACTIVA", label: MACHINE_STATUS_LABELS.ACTIVA }]}
            disabled
            title="El backend crea la máquina como Activa; el estado se actualiza luego."
            hint="El alta se registra como Activa. El backend no permite definir otro estado al crear."
          />

          {formError && <Alert tone="error">{formError}</Alert>}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              variant="secondary"
              onClick={() => setModalOpen(false)}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Registrando…" : "Registrar máquina"}
            </Button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}

function metricCells(row: NonNullable<ConsolidatedMachineReportDTO>["totals"]) {
  return <>
    <td className="p-2">{fmtLiters(row.fuelPurchasedLiters)}</td>
    <td className="p-2">{fmtLiters(row.fuelConsumedLiters)}</td>
    <td className="p-2">{fmtLiters(row.fuelBalanceLiters)}</td>
    <td className="p-2">{fmtNumber(row.usageHours)} h</td>
    <td className="p-2">{fmtNumber(row.hectares)} ha</td>
    <td className="p-2">$ {fmtNumber(row.maintenanceCost)}</td>
    <td className="p-2">$ {fmtNumber(row.repairCost)}</td>
  </>;
}

function today(): string {
  return argentineToday();
}

function emptyMaintenance(machineId = ""): MaintenanceForm {
  return { machineId, type: "MANTENIMIENTO", date: today(), cost: "", spareParts: "", observations: "", machineStatus: "" };
}
