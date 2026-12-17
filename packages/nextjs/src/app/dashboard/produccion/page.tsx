"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { DashboardLayout } from "@/components/ui/layout";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
} from "@/components/ui/primitives";
import { Alert, useToast } from "@/components/ui/feedback";
import { SelectField, TextField } from "@/components/ui/form";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Pager, SearchField, useFilteredPagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { isAdminRole, navItems } from "@/components/ui/nav";
import { useAuth } from "@/components/ui/auth";
import {
  PrescriptionEditor,
  type EditorContext,
} from "@/components/recetas/prescription-editor";
import { PrescriptionDetail } from "@/components/recetas/prescription-detail";
import {
  PeopleIcon,
  PlusIcon,
  ProductionIcon,
  RefreshIcon,
} from "@/components/ui/icons";
import {
  ApiError,
  createTask,
  deleteTask,
  getRecipe,
  listFarms,
  listLots,
  listRecipesByLot,
  listLaborTypes,
  listTasks,
  listUsers,
  updateTask,
  type FarmDTO,
  type LotDTO,
  type PrescriptionStatus,
  type RecipeDetailDTO,
  type TaskDTO,
  type LaborTypeDTO,
  type UpdateTaskBody,
  type UserDTO,
} from "@/api/client";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

type TaskStatus = TaskDTO["status"];

const pad2 = (value: number) => String(value).padStart(2, "0");

const dayFmt = new Intl.DateTimeFormat("es-AR", {
  weekday: "long",
  day: "2-digit",
  month: "long",
  year: "numeric",
});

/** Local YYYY-MM-DD for "today", matching the native date input value. */
function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Local HH:mm for "now", matching the native time input value. */
function nowTimeKey(): string {
  const d = new Date();
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Buckets an ISO timestamp into its local calendar day (YYYY-MM-DD). */
function localDayKey(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** HH:mm parsed locally from an ISO timestamp. */
function fmtTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Elapsed time between start and finish, only when both are usable. */
function fmtDuration(startedAt: string | null, finishedAt: string | null): string | null {
  if (!startedAt || !finishedAt) return null;
  const start = new Date(startedAt).getTime();
  const end = new Date(finishedAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  const totalMinutes = Math.round((end - start) / 60000);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

/** Combines a date key + time key into a local ISO timestamp. */
function toIso(dateKey: string, timeKey: string): string | null {
  if (!dateKey || !timeKey) return null;
  const [year, month, day] = dateKey.split("-").map(Number);
  const [hour, minute] = timeKey.split(":").map(Number);
  if (!year || !month || !day || !Number.isFinite(hour) || !Number.isFinite(minute)) {
    return null;
  }
  const d = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function fmtDayLabel(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  if (!year || !month || !day) return dateKey;
  const d = new Date(year, month - 1, day);
  if (Number.isNaN(d.getTime())) return dateKey;
  const label = dayFmt.format(d);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Resolves the operator line without inventing data. */
function describeOperators(task: TaskDTO): string {
  if (!Array.isArray(task.operators) || task.operators.length === 0) {
    return "Sin operarios asignados";
  }
  const names = task.operators
    .map((operator) => operator?.name)
    .filter((name): name is string => Boolean(name && name.trim()));
  if (names.length > 0) return names.join(", ");
  return `${task.operators.length} ${
    task.operators.length === 1 ? "operario" : "operarios"
  }`;
}

/** Joins Spanish labels with a final "y" instead of a trailing comma. */
function joinWithY(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.body as { message?: string } | string | null;
    const apiMessage =
      body && typeof body === "object" && typeof body.message === "string"
        ? body.message
        : null;
    if (err.status === 400) return apiMessage ?? "Los datos enviados no son válidos.";
    if (err.status === 401) return "Tu sesión expiró. Volvé a iniciar sesión.";
    if (err.status === 404) return "El recurso ya no existe o fue eliminado.";
    if (err.status === 409) return apiMessage ?? "La tarea ya fue modificada.";
    return `No se pudo completar la acción (código ${err.status}).`;
  }
  return "Ocurrió un error inesperado. Intentá nuevamente.";
}

/**
 * Prescription state of an activity from `Task.prescriptionStatus`.
 * `NO_REQUIERE` (and an unknown/missing value) render nothing: a task type that
 * does not require a prescription is not flagged as missing one.
 */
function PrescriptionStateBadge({ status }: { status?: PrescriptionStatus }) {
  if (status === "SIN_RECETA") return <Badge tone="wheat">Sin receta</Badge>;
  if (status === "CON_RECETA") return <Badge tone="green">Con receta</Badge>;
  return null;
}

/** A task that already started freezes its prescription (R7). */
function isTaskStarted(status: TaskDTO["status"]): boolean {
  return status === "EN_PROGRESO" || status === "FINALIZADA";
}

/* ------------------------------------------------------------------ */
/* Status signals (operate plan legend: field green = done, signal =  */
/* in progress, empty = not started, clay = cancelled)                */
/* ------------------------------------------------------------------ */

type OpStatus = "pendiente" | "aprobado" | "rechazado" | "vacio";

type StatusMeta = {
  label: string;
  /** Operate plan/legend status driving the swatch. */
  dataStatus: OpStatus;
  /** Live pulse for in-progress tasks. */
  pulse: boolean;
};

const STATUS_META: Record<TaskStatus, StatusMeta> = {
  PENDIENTE: {
    label: "No iniciada",
    dataStatus: "vacio",
    pulse: false,
  },
  EN_PROGRESO: {
    label: "En progreso",
    dataStatus: "pendiente",
    pulse: true,
  },
  FINALIZADA: {
    label: "Finalizada",
    dataStatus: "aprobado",
    pulse: false,
  },
  CANCELADA: {
    label: "Cancelada",
    dataStatus: "rechazado",
    pulse: false,
  },
};

const STATUS_ORDER: TaskStatus[] = [
  "PENDIENTE",
  "EN_PROGRESO",
  "FINALIZADA",
  "CANCELADA",
];

type TimelineRow = {
  task: TaskDTO;
  laborTypeName: string;
  farmName: string;
  lotName: string;
  operatorsLabel: string;
  time: string | null;
  duration: string | null;
};

/** A prescription loaded for the read-only detail modal. */
type PrescriptionView = {
  recipe: RecipeDetailDTO;
  laborTypeName: string;
  farmName: string;
  lotName: string;
};

/**
 * Auxiliary collections the board can live without. `true` means its read
 * failed, so anything that depends on it must degrade instead of showing
 * empty-but-valid data. Only `listTasks` is required: `GET /tasks` already
 * carries the lot/farm/task-type/operator names the board renders.
 */
type Degraded = {
  lots: boolean;
  farms: boolean;
  laborTypes: boolean;
  users: boolean;
};

const NO_DEGRADED: Degraded = {
  lots: false,
  farms: false,
  laborTypes: false,
  users: false,
};

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function ProduccionPage() {
  const toast = useToast();
  const { user } = useAuth();
  const isAdmin = isAdminRole(user?.role);
  // Only INGENIERO may write or edit a prescription.
  const canEditPrescription = user?.role === "INGENIERO";

  const [tasks, setTasks] = useState<TaskDTO[]>([]);
  const [lots, setLots] = useState<LotDTO[]>([]);
  const [farms, setFarms] = useState<FarmDTO[]>([]);
  const [laborTypes, setLaborTypes] = useState<LaborTypeDTO[]>([]);
  const [users, setUsers] = useState<UserDTO[]>([]);
  const [degraded, setDegraded] = useState<Degraded>(NO_DEGRADED);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [selectedDate, setSelectedDate] = useState(todayKey);

  const [prescriptionView, setPrescriptionView] = useState<PrescriptionView | null>(null);
  const [editorContext, setEditorContext] = useState<EditorContext | null>(null);
  const [editorRecipeId, setEditorRecipeId] = useState<string | null>(null);
  const [prescriptionError, setPrescriptionError] = useState<string | null>(null);
  const [prescriptionBusyTaskId, setPrescriptionBusyTaskId] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setLoading(true);
    setError(null);
    setVersion((v) => v + 1);
  }, []);

  /**
   * Finds the prescription of a task by lot (`GET /recipes?lotId=`, matched on
   * `taskId`) and either loads its detail (`GET /recipes/:id`) or opens the
   * editor. The read-only detail is used for "Ver receta".
   */
  const openPrescription = useCallback(
    async (row: TimelineRow, intent: "view" | "edit") => {
      if (prescriptionBusyTaskId) return;
      setPrescriptionError(null);
      setPrescriptionBusyTaskId(row.task.id);
      try {
        const recipes = await listRecipesByLot(row.task.lotId);
        const match = (Array.isArray(recipes) ? recipes : []).find(
          (recipe) => recipe.taskId === row.task.id,
        );
        if (!match) {
          setPrescriptionError(
            "La actividad figura con receta, pero no se encontró la receta de su lote.",
          );
          return;
        }
        if (intent === "edit") {
          setEditorRecipeId(match.id);
          setEditorContext({
            taskId: row.task.id,
            laborTypeName: row.laborTypeName,
            farmName: row.farmName,
            lotName: row.lotName,
            lotArea: null,
            status: row.task.status,
            startedAt: row.task.startedAt,
          });
        } else {
          const detail = await getRecipe(match.id);
          setPrescriptionView({
            recipe: detail,
            laborTypeName: row.laborTypeName,
            farmName: row.farmName,
            lotName: row.lotName,
          });
        }
      } catch (err) {
        setPrescriptionError(describeError(err));
      } finally {
        setPrescriptionBusyTaskId(null);
      }
    },
    [prescriptionBusyTaskId],
  );

  useEffect(() => {
    let alive = true;

    // Only `listTasks` is required to render the board: `GET /tasks` already
    // enriches every task with its lot, farm, task-type and operator names. The
    // auxiliary catalogues below are read best-effort, so a role that cannot
    // read one of them (e.g. `GET /users` is ADMIN/SUPERVISOR-only) still gets
    // the board instead of a blank page.
    Promise.allSettled([
      listTasks(),
      listLots(),
      listFarms(),
      listLaborTypes(),
      listUsers(),
    ])
      .then((results) => {
        if (!alive) return;
        const [tasksResult, lotsResult, farmsResult, typesResult, usersResult] = results;

        if (tasksResult.status === "rejected") {
          setError(describeError(tasksResult.reason));
          return;
        }

        setTasks(Array.isArray(tasksResult.value) ? tasksResult.value : []);
        setLots(
          lotsResult.status === "fulfilled" && Array.isArray(lotsResult.value)
            ? lotsResult.value
            : [],
        );
        setFarms(
          farmsResult.status === "fulfilled" && Array.isArray(farmsResult.value)
            ? farmsResult.value
            : [],
        );
        setLaborTypes(
          typesResult.status === "fulfilled" && Array.isArray(typesResult.value)
            ? typesResult.value
            : [],
        );
        setUsers(
          usersResult.status === "fulfilled" && Array.isArray(usersResult.value)
            ? usersResult.value
            : [],
        );
        setDegraded({
          lots: lotsResult.status === "rejected",
          farms: farmsResult.status === "rejected",
          laborTypes: typesResult.status === "rejected",
          users: usersResult.status === "rejected",
        });
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [version]);

  const lotById = useMemo(() => new Map(lots.map((lot) => [lot.id, lot])), [lots]);
  const farmById = useMemo(() => new Map(farms.map((farm) => [farm.id, farm])), [farms]);
  const typeById = useMemo(
    () => new Map(laborTypes.map((type) => [type.id, type])),
    [laborTypes],
  );

  /**
   * Names of the board-relevant catalogues that failed to load. Only these are
   * surfaced as a page-level notice: `users` is deliberately ADMIN/SUPERVISOR
   * only, so its absence for other roles is expected, not an incident.
   */
  const degradedCatalogueLabels = useMemo(() => {
    const labels: string[] = [];
    if (degraded.lots) labels.push("los lotes");
    if (degraded.farms) labels.push("los campos");
    if (degraded.laborTypes) labels.push("las labores");
    return labels;
  }, [degraded]);

  /** Tasks of the selected day, ordered by start time ascending. */
  const dayTasks = useMemo(
    () =>
      tasks
        .filter((task) => localDayKey(task.startedAt) === selectedDate)
        .sort((a, b) => {
          const at = a.startedAt ? new Date(a.startedAt).getTime() : Number.POSITIVE_INFINITY;
          const bt = b.startedAt ? new Date(b.startedAt).getTime() : Number.POSITIVE_INFINITY;
          return at - bt;
        }),
    [tasks, selectedDate],
  );

  const counts = useMemo(() => {
    const acc: Record<TaskStatus, number> = {
      PENDIENTE: 0,
      EN_PROGRESO: 0,
      FINALIZADA: 0,
      CANCELADA: 0,
    };
    dayTasks.forEach((task) => {
      acc[task.status] += 1;
    });
    return acc;
  }, [dayTasks]);

  const rows = useMemo<TimelineRow[]>(
    () =>
      dayTasks.map((task) => {
        const lot = lotById.get(task.lotId);
        const farmName =
          task.farmName ??
          (lot ? farmById.get(lot.farmId)?.name : undefined) ??
          (degraded.farms ? "Campo no disponible" : "Sin campo");
        const laborTypeName =
          task.laborTypeName ??
          typeById.get(task.laborTypeId)?.name ??
          (degraded.laborTypes ? "Labor no disponible" : "Sin labor");
        const lotName =
          task.lotName ?? lot?.name ?? (degraded.lots ? "Lote no disponible" : "Sin lote");
        return {
          task,
          laborTypeName,
          farmName,
          lotName,
          operatorsLabel: describeOperators(task),
          time: fmtTime(task.startedAt),
          duration: fmtDuration(task.startedAt, task.finishedAt),
        };
      }),
    [dayTasks, lotById, farmById, typeById, degraded],
  );

  const rowList = useFilteredPagination(
    rows,
    (r) => `${r.laborTypeName} ${r.farmName} ${r.lotName} ${r.operatorsLabel}`,
  );

  /* ----- Create task modal ----- */
  const [createOpen, setCreateOpen] = useState(false);
  const [createFarmId, setCreateFarmId] = useState("");
  const [createLotId, setCreateLotId] = useState("");
  const [createLaborTypeId, setCreateLaborTypeId] = useState("");
  const [createDate, setCreateDate] = useState(todayKey);
  const [createTime, setCreateTime] = useState(nowTimeKey);
  const [createOperatorId, setCreateOperatorId] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  /* ----- Edit task modal ----- */
  const [editTaskId, setEditTaskId] = useState<string | null>(null);
  const [editFarmId, setEditFarmId] = useState("");
  const [editLotId, setEditLotId] = useState("");
  const [editLaborTypeId, setEditLaborTypeId] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editTime, setEditTime] = useState("");
  const [editOperatorId, setEditOperatorId] = useState("");
  const [editStatus, setEditStatus] = useState<TaskStatus>("PENDIENTE");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  /* ----- Delete confirmation ----- */
  const [deleteTarget, setDeleteTarget] = useState<TaskDTO | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const farmOptions = useMemo(
    () =>
      farms.map((farm) => ({
        value: farm.id,
        label: farm.name,
        hint: farm.clientName,
      })),
    [farms],
  );
  const lotOptions = useMemo(
    () =>
      lots
        .filter((lot) => lot.farmId === createFarmId)
        .map((lot) => ({ value: lot.id, label: lot.name })),
    [lots, createFarmId],
  );
  const laborTypeOptions = useMemo(
    () => laborTypes.map((type) => ({ value: type.id, label: type.name })),
    [laborTypes],
  );
  const operatorOptions = useMemo(
    () => [
      { value: "", label: "Sin asignar" },
      ...users
        .filter((u) => u.role === "OPERARIO" && u.active !== false)
        .map((u) => ({ value: u.id, label: u.username ?? u.email })),
    ],
    [users],
  );

  const editLotOptions = useMemo(
    () =>
      lots
        .filter((lot) => lot.farmId === editFarmId)
        .map((lot) => ({ value: lot.id, label: lot.name })),
    [lots, editFarmId],
  );

  const editOperatorOptions = useMemo(() => {
    const base = [
      { value: "", label: "Sin asignar" },
      ...users
        .filter((u) => u.role === "OPERARIO" && u.active !== false)
        .map((u) => ({ value: u.id, label: u.username ?? u.email })),
    ];
    if (editOperatorId === "__multiple__") {
      return [
        { value: "__multiple__", label: "Mantener operarios actuales" },
        ...base,
      ];
    }
    return base;
  }, [users, editOperatorId]);

  const openCreate = useCallback(() => {
    setCreateFarmId("");
    setCreateLotId("");
    setCreateLaborTypeId("");
    // `selectedDate` defaults to today, so the default is "today" in the common case.
    setCreateDate(selectedDate || todayKey());
    setCreateTime(nowTimeKey());
    setCreateOperatorId("");
    setCreateError(null);
    setCreateOpen(true);
  }, [selectedDate]);

  const canCreate = farms.length > 0 && laborTypes.length > 0;
  const createBlockedReason = degraded.farms
    ? "No se pudieron cargar los campos. Reintentá."
    : degraded.laborTypes
      ? "No se pudieron cargar las labores. Reintentá."
      : farms.length === 0
        ? "Cargá al menos un campo para crear una tarea."
        : laborTypes.length === 0
          ? "Cargá al menos una labor para crear una tarea."
          : undefined;

  const handleCreate = useCallback(async () => {
    if (creating) return;
    if (!createFarmId) {
      setCreateError("Seleccioná un campo.");
      return;
    }
    if (!createLotId) {
      setCreateError("Seleccioná un lote.");
      return;
    }
    if (!createLaborTypeId) {
      setCreateError("Seleccioná una labor.");
      return;
    }
    if (!createDate) {
      setCreateError("Indicá una fecha.");
      return;
    }
    const startedAt = toIso(createDate, createTime);
    if (!startedAt) {
      setCreateError("Indicá una hora válida.");
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      await createTask({
        lotId: createLotId,
        laborTypeId: createLaborTypeId,
        startedAt,
        ...(createOperatorId ? { operatorId: createOperatorId } : {}),
      });

      toast.success(
        createOperatorId
          ? "Tarea creada y operario asignado."
          : "Tarea creada sin operario asignado.",
      );

      setCreateOpen(false);
      refresh();
    } catch (err) {
      const message = describeError(err);
      setCreateError(message);
      toast.error(message);
    } finally {
      setCreating(false);
    }
  }, [
    creating,
    createFarmId,
    createLotId,
    createLaborTypeId,
    createDate,
    createTime,
    createOperatorId,
    toast,
    refresh,
  ]);

  const openEdit = useCallback(
    (task: TaskDTO) => {
      const lot = lotById.get(task.lotId);
      setEditTaskId(task.id);
      setEditFarmId(lot?.farmId ?? "");
      setEditLotId(task.lotId);
      setEditLaborTypeId(task.laborTypeId);
      setEditDate(localDayKey(task.startedAt) ?? todayKey());
      setEditTime(fmtTime(task.startedAt) ?? nowTimeKey());
      const operators = task.operators ?? [];
      setEditOperatorId(
        operators.length > 1 ? "__multiple__" : (operators[0]?.id ?? ""),
      );
      setEditStatus(task.status);
      setEditError(null);
    },
    [lotById],
  );

  const handleEdit = useCallback(async () => {
    if (savingEdit || !editTaskId) return;
    if (!editFarmId) {
      setEditError("Seleccioná un campo.");
      return;
    }
    if (!editLotId) {
      setEditError("Seleccioná un lote.");
      return;
    }
    if (!editLaborTypeId) {
      setEditError("Seleccioná una labor.");
      return;
    }
    if (!editDate) {
      setEditError("Indicá una fecha.");
      return;
    }
    const startedAt = toIso(editDate, editTime);
    if (!startedAt) {
      setEditError("Indicá una hora válida.");
      return;
    }

    const body: UpdateTaskBody = {
      lotId: editLotId,
      laborTypeId: editLaborTypeId,
      startedAt,
      status: editStatus,
    };
    if (editOperatorId !== "__multiple__") {
      body.operatorId = editOperatorId || null;
    }

    setSavingEdit(true);
    setEditError(null);
    try {
      await updateTask(editTaskId, body);
      toast.success("Tarea actualizada.");
      setEditTaskId(null);
      refresh();
    } catch (err) {
      const message = describeError(err);
      setEditError(message);
      toast.error(message);
    } finally {
      setSavingEdit(false);
    }
  }, [
    savingEdit,
    editTaskId,
    editFarmId,
    editLotId,
    editLaborTypeId,
    editDate,
    editTime,
    editOperatorId,
    editStatus,
    toast,
    refresh,
  ]);

  const handleDelete = useCallback(async () => {
    if (deleting || !deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteTask(deleteTarget.id);
      toast.success("Tarea eliminada.");
      setDeleteTarget(null);
      refresh();
    } catch (err) {
      const message = describeError(err);
      setDeleteError(message);
      toast.error(message);
    } finally {
      setDeleting(false);
    }
  }, [deleting, deleteTarget, toast, refresh]);

  const dayLabel = selectedDate ? fmtDayLabel(selectedDate) : "la fecha seleccionada";

  return (
    <DashboardLayout
      title="Producción"
      sidebarItems={navItems}
      breadcrumb="Línea de tiempo diaria de labores por campo y lote"
    >
      {/* Command header */}
      <section className="op-plate mb-5 flex flex-wrap items-end justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <p className="op-label">Línea de tiempo del día</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink">Tareas del día</h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-soft">
            Tareas iniciadas en la fecha seleccionada, ordenadas por hora de inicio y coloreadas
            por estado.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="text-right">
            {loading ? (
              <div className="skeleton ml-auto h-8 w-14" aria-hidden="true" />
            ) : (
              <p className="op-num text-3xl font-bold leading-none text-ink">{dayTasks.length}</p>
            )}
            <p className="op-label mt-1">Tareas del día</p>
            {!loading && (
              <p className="op-caption mt-0.5">{counts.FINALIZADA} finalizadas</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={refresh}
              disabled={loading}
              className="op-btn"
              aria-busy={loading}
            >
              <RefreshIcon className="h-4 w-4" />
              {loading ? "Actualizando…" : "Actualizar"}
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={openCreate}
                disabled={!canCreate}
                title={createBlockedReason}
                className="op-btn op-btn--primary"
              >
                <PlusIcon className="h-4 w-4" />
                Nueva tarea
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Day selector + status legend */}
      <div className="op-plate mb-5 px-5 py-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="w-full sm:w-56">
            <TextField
              label="Fecha"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
          </div>
          <div className="w-full sm:w-72">
            <SearchField value={rowList.query} onChange={rowList.setQuery} label="Buscar tarea" placeholder="Buscar labor, campo o lote…" />
          </div>
          <p className="op-caption">
            {selectedDate ? dayLabel : "Elegí una fecha para ver sus tareas."}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STATUS_ORDER.map((status) => {
            const meta = STATUS_META[status];
            return (
              <div
                key={status}
                className="flex items-center gap-2 border border-agro-border bg-base-subtle/40 px-3 py-2"
              >
                <span className="op-swatch" data-status={meta.dataStatus} aria-hidden="true" />
                <span className="truncate text-xs font-medium text-ink-soft">
                  {meta.label}
                </span>
                <span className="op-num ml-auto text-sm font-semibold text-ink">
                  {counts[status]}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {error && (
        <Alert tone="error" title="No se pudo cargar la línea de tiempo" className="mb-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button variant="secondary" onClick={refresh}>
              Reintentar
            </Button>
          </div>
        </Alert>
      )}

      {!loading && !error && degradedCatalogueLabels.length > 0 && (
        <Alert tone="warning" title="Datos parciales" className="mb-5">
          No se pudieron cargar {joinWithY(degradedCatalogueLabels)}. Las tareas se
          muestran igual, pero algunos nombres pueden faltar.
        </Alert>
      )}

      {prescriptionError && (
        <Alert
          tone="error"
          title="No se pudo abrir la receta"
          className="mb-5"
          onDismiss={() => setPrescriptionError(null)}
        >
          {prescriptionError}
        </Alert>
      )}

      {loading ? (
        <TimelineSkeleton />
      ) : error ? null : rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ProductionIcon />}
            title={selectedDate ? "No hay tareas para esta fecha" : "Seleccioná una fecha"}
            subtitle={
              selectedDate
                ? `No se registraron tareas iniciadas el ${dayLabel}.`
                : "Elegí un día para ver sus tareas."
            }
          />
        </Card>
      ) : (
        <ol className="space-y-0">
          {rowList.rows.map((row, index) => {
            const { task, laborTypeName, farmName, lotName, operatorsLabel, time, duration } =
              row;
            const meta = STATUS_META[task.status];
            const isFirst = index === 0;
            const isLast = index === rows.length - 1;
            return (
              <li
                key={task.id}
                className="grid grid-cols-1 sm:grid-cols-[4.5rem_1.5rem_1fr] sm:gap-x-4"
              >
                {/* Hour rail (desktop) */}
                <div className="hidden pt-4 text-right sm:block">
                  <time className="op-num text-sm font-semibold text-ink-soft">
                    {time ?? "—"}
                  </time>
                </div>

                {/* Vertical rail + node */}
                <div className="relative hidden justify-center sm:flex" aria-hidden="true">
                  {!isFirst && (
                    <span className="absolute left-1/2 top-0 h-[22px] w-px -translate-x-1/2 bg-agro-border" />
                  )}
                  {!isLast && (
                    <span className="absolute bottom-0 left-1/2 top-[22px] w-px -translate-x-1/2 bg-agro-border" />
                  )}
                  <span className="absolute left-1/2 top-4 -translate-x-1/2">
                    {meta.pulse && (
                      <span className="animate-pulse-soft absolute -inset-1.5 rounded-full bg-[var(--op-signal)] opacity-20" />
                    )}
                    <span className="op-swatch relative" data-status={meta.dataStatus} />
                  </span>
                </div>

                {/* Task card */}
                <div className="pb-4">
                  <Card className="overflow-hidden p-4">
                    {/* Time inline (mobile) */}
                    <div className="mb-2 flex items-center gap-2 sm:hidden">
                      <span className="op-num inline-flex items-center rounded-md bg-base-subtle px-2 py-0.5 text-xs font-semibold text-ink-soft">
                        {time ?? "Sin horario"}
                      </span>
                      {duration && (
                        <span className="text-xs font-medium text-ink-faint">
                          {duration}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="op-swatch" data-status={meta.dataStatus} aria-hidden="true" />
                          <h3 className="text-base font-semibold text-ink">
                            {laborTypeName}
                          </h3>
                          <span className="op-label">{meta.label}</span>
                        </div>

                        <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-sm">
                          <span className="font-medium text-ink">{farmName}</span>
                          <span className="text-ink-faint">·</span>
                          <span className="text-ink-soft">{lotName}</span>
                        </p>

                        <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-faint">
                          <PeopleIcon className="h-3.5 w-3.5" />
                          {operatorsLabel}
                        </p>
                      </div>

                      {/* Time + duration (desktop) */}
                      <div className="hidden shrink-0 text-right sm:block">
                        <time className="op-num text-sm font-semibold text-ink">
                          {time ?? "Sin horario"}
                        </time>
                        {duration && (
                          <p className="mt-0.5 text-xs font-medium text-ink-faint">
                            {duration}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Prescription state (from Task.prescriptionStatus) */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-agro-border pt-3">
                      <PrescriptionStateBadge status={task.prescriptionStatus} />
                      <div className="flex flex-wrap items-center gap-2">
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              className="op-btn op-btn--quiet"
                              onClick={() => openEdit(task)}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className="op-btn op-btn--quiet"
                              onClick={() => {
                                setDeleteError(null);
                                setDeleteTarget(task);
                              }}
                            >
                              Eliminar
                            </button>
                          </>
                        )}
                        {task.prescriptionStatus === "CON_RECETA" && (
                          <>
                            <button
                              type="button"
                              className="op-btn op-btn--quiet"
                              onClick={() => void openPrescription(row, "view")}
                              disabled={prescriptionBusyTaskId === task.id}
                              aria-busy={prescriptionBusyTaskId === task.id}
                            >
                              {prescriptionBusyTaskId === task.id
                                ? "Abriendo…"
                                : "Ver receta"}
                            </button>
                            {canEditPrescription && !isTaskStarted(task.status) && (
                              <button
                                type="button"
                                className="op-btn op-btn--primary"
                                onClick={() => void openPrescription(row, "edit")}
                                disabled={prescriptionBusyTaskId === task.id}
                              >
                                Editar receta
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </Card>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <Pager {...rowList} loading={loading} />

      {/* Nueva tarea (ADMIN) */}
      {isAdmin && (
        <Modal
          open={createOpen}
          onClose={() => {
            if (!creating) setCreateOpen(false);
          }}
          title="Nueva tarea"
          subtitle="Elegí campo, lote, labor, fecha y hora. El operario es opcional."
          widthClass="max-w-xl"
          footer={
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setCreateOpen(false)}
                disabled={creating}
              >
                Cancelar
              </Button>
              <span title={createBlockedReason}>
                <Button
                  onClick={() => void handleCreate()}
                  disabled={creating || !canCreate}
                >
                  {creating ? "Creando…" : "Crear tarea"}
                </Button>
              </span>
            </div>
          }
        >
          <div className="space-y-4">
            {createError && <Alert tone="error">{createError}</Alert>}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <SearchableSelect
                label="Campo"
                value={createFarmId}
                options={farmOptions}
                onSelect={(value) => {
                  setCreateFarmId(value);
                  setCreateLotId("");
                }}
                placeholder="Buscar campo o cliente…"
                disabled={creating || farms.length === 0}
                required
              />
              <SelectField
                label="Lote"
                value={createLotId}
                onChange={(e) => setCreateLotId(e.target.value)}
                options={lotOptions}
                placeholder={
                  createFarmId ? "Seleccioná un lote" : "Elegí un campo primero"
                }
                disabled={creating || !createFarmId || lotOptions.length === 0}
                required
                hint={
                  createFarmId && lotOptions.length === 0
                    ? "El campo elegido no tiene lotes cargados."
                    : undefined
                }
              />
            </div>

            <SelectField
              label="Labor"
              value={createLaborTypeId}
              onChange={(e) => setCreateLaborTypeId(e.target.value)}
              options={laborTypeOptions}
              placeholder="Seleccioná una labor"
              disabled={creating || laborTypes.length === 0}
              required
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <TextField
                label="Fecha"
                type="date"
                value={createDate}
                onChange={(e) => setCreateDate(e.target.value)}
                disabled={creating}
                required
              />
              <TextField
                label="Hora"
                type="time"
                value={createTime}
                onChange={(e) => setCreateTime(e.target.value)}
                disabled={creating}
              />
            </div>

            <SelectField
              label="Operario"
              value={createOperatorId}
              onChange={(e) => setCreateOperatorId(e.target.value)}
              options={operatorOptions}
              disabled={creating || degraded.users}
              hint={
                degraded.users
                  ? "No se pudo cargar la lista de operarios. Podés asignar el operario más tarde."
                  : "Opcional. Podés asignarlo ahora o más tarde."
              }
            />
          </div>
        </Modal>
      )}

      {/* Editar tarea (ADMIN) */}
      {isAdmin && editTaskId && (
        <Modal
          open
          onClose={() => {
            if (!savingEdit) setEditTaskId(null);
          }}
          title="Editar tarea"
          subtitle="Corregí campo, lote, labor, fecha, hora, operario o estado."
          widthClass="max-w-xl"
          footer={
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setEditTaskId(null)}
                disabled={savingEdit}
              >
                Cancelar
              </Button>
              <Button onClick={() => void handleEdit()} disabled={savingEdit}>
                {savingEdit ? "Guardando…" : "Guardar cambios"}
              </Button>
            </div>
          }
        >
          <div className="space-y-4">
            {editError && <Alert tone="error">{editError}</Alert>}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <SearchableSelect
                label="Campo"
                value={editFarmId}
                options={farmOptions}
                onSelect={(value) => {
                  setEditFarmId(value);
                  setEditLotId("");
                }}
                placeholder="Buscar campo o cliente…"
                disabled={savingEdit || farms.length === 0}
                required
              />
              <SelectField
                label="Lote"
                value={editLotId}
                onChange={(e) => setEditLotId(e.target.value)}
                options={editLotOptions}
                placeholder={
                  editFarmId ? "Seleccioná un lote" : "Elegí un campo primero"
                }
                disabled={savingEdit || !editFarmId || editLotOptions.length === 0}
                required
                hint={
                  editFarmId && editLotOptions.length === 0
                    ? "El campo elegido no tiene lotes cargados."
                    : undefined
                }
              />
            </div>

            <SelectField
              label="Labor"
              value={editLaborTypeId}
              onChange={(e) => setEditLaborTypeId(e.target.value)}
              options={laborTypeOptions}
              placeholder="Seleccioná una labor"
              disabled={savingEdit || laborTypes.length === 0}
              required
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <TextField
                label="Fecha"
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                disabled={savingEdit}
                required
              />
              <TextField
                label="Hora"
                type="time"
                value={editTime}
                onChange={(e) => setEditTime(e.target.value)}
                disabled={savingEdit}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <SelectField
                label="Operario"
                value={editOperatorId}
                onChange={(e) => setEditOperatorId(e.target.value)}
                options={editOperatorOptions}
                disabled={savingEdit || degraded.users}
                hint={
                  editOperatorId === "__multiple__"
                    ? "Se mantienen los operarios actuales. Si elegís otro, se reemplazan."
                    : degraded.users
                      ? "No se pudo cargar la lista de operarios."
                      : "Opcional. Podés cambiarlo o dejarlo sin asignar."
                }
              />
              <SelectField
                label="Estado"
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as TaskStatus)}
                options={STATUS_ORDER.map((status) => ({
                  value: status,
                  label: STATUS_META[status].label,
                }))}
                disabled={savingEdit}
              />
            </div>
          </div>
        </Modal>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        onConfirm={() => void handleDelete()}
        title="Eliminar tarea"
        confirmLabel="Eliminar"
        loading={deleting}
        message={
          <>
            <p>
              ¿Eliminar la tarea
              {deleteTarget
                ? ` de ${deleteTarget.laborTypeName ?? "labor"} en ${
                    deleteTarget.farmName ?? "el campo"
                  } · ${deleteTarget.lotName ?? deleteTarget.lotId}`
                : ""}
              ?
            </p>
            <p className="mt-2">Esta acción no se puede deshacer.</p>
            {deleteError && (
              <p role="alert" className="mt-2 text-xs font-medium text-danger">
                {deleteError}
              </p>
            )}
          </>
        }
      />

      {/* Receta fitosanitaria (lectura) */}
      <Modal
        open={prescriptionView !== null}
        onClose={() => setPrescriptionView(null)}
        title="Receta fitosanitaria"
        subtitle={
          prescriptionView
            ? `${prescriptionView.laborTypeName} · ${prescriptionView.farmName} · ${prescriptionView.lotName}`
            : undefined
        }
        widthClass="max-w-2xl"
      >
        {prescriptionView && (
          <PrescriptionDetail
            recipe={prescriptionView.recipe}
            laborTypeName={prescriptionView.laborTypeName}
            farmName={prescriptionView.farmName}
            lotName={prescriptionView.lotName}
          />
        )}
      </Modal>

      {editorContext && (
        <PrescriptionEditor
          key={editorContext.taskId}
          mode="edit"
          context={editorContext}
          recipeId={editorRecipeId}
          onClose={() => {
            setEditorContext(null);
            setEditorRecipeId(null);
          }}
          onSaved={() => {
            setEditorContext(null);
            setEditorRecipeId(null);
            refresh();
          }}
        />
      )}
    </DashboardLayout>
  );
}

/* ------------------------------------------------------------------ */
/* Loading skeleton                                                    */
/* ------------------------------------------------------------------ */

function TimelineSkeleton() {
  return (
    <div className="space-y-0" aria-hidden="true">
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="grid grid-cols-1 sm:grid-cols-[4.5rem_1.5rem_1fr] sm:gap-x-4"
        >
          <div className="hidden pt-4 sm:block">
            <Skeleton className="ml-auto h-4 w-10" />
          </div>
          <div className="relative hidden justify-center sm:flex">
            <Skeleton className="mt-4 h-3 w-3 rounded-full" />
          </div>
          <div className="pb-4">
            <Card className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-4 w-56" />
                  <Skeleton className="h-3 w-32" />
                </div>
                <Skeleton className="h-6 w-24 rounded-full" />
              </div>
            </Card>
          </div>
        </div>
      ))}
    </div>
  );
}
