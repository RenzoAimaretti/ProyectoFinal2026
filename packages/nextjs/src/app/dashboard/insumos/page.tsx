"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from "react";
import { DashboardLayout } from "@/components/ui/layout";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Modal,
  StatusBadge,
  TabButton,
  type StatusMap,
} from "@/components/ui/primitives";
import { Alert, useToast } from "@/components/ui/feedback";
import { DataTable, type DataTableColumn } from "@/components/ui/table";
import { Pager, SearchField, useFilteredPagination, usePagination } from "@/components/ui/pagination";
import { SelectField, TextField } from "@/components/ui/form";
import { isAdminRole, isClientRole, navItems } from "@/components/ui/nav";
import { useAuth } from "@/components/ui/auth";
import {
  CameraIcon,
  ChevronDownIcon,
  InboxIcon,
  InputsIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  XIcon,
} from "@/components/ui/icons";
import {
  RECEPTION_BADGE,
  ReceptionReviewDrawer,
} from "@/components/reviews/reception-review-drawer";
import {
  ApiError,
  createReception,
  getMyClient,
  listClients,
  listInputs,
  listReceptions,
  listStockSummary,
  uploadReceptionPhoto,
  STOCK_STATUS_LABELS,
  type ClientDTO,
  type InputDTO,
  type ReceptionDTO,
  type StockBalanceSummaryItemDTO,
  type StockStatus,
} from "@/api/client";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const dateFmt = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const numberFmt = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

function fmtDate(value: string): string {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value.slice(0, 10) : dateFmt.format(d);
}

const STOCK_BALANCE_BADGE: StatusMap<StockStatus> = {
  FALTANTE: { label: STOCK_STATUS_LABELS.FALTANTE, tone: "earth" },
  OK: { label: STOCK_STATUS_LABELS.OK, tone: "green" },
  SOBRANTE: { label: STOCK_STATUS_LABELS.SOBRANTE, tone: "wheat" },
};

const MAX_RECEPTION_PHOTOS = 5;

/** Semantic text tone for a shortage (negative) / surplus (positive) variance. */
function varianceTone(variance: number): string {
  return variance < 0 ? "text-danger" : variance > 0 ? "text-success" : "text-ink-soft";
}

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.body as { message?: string } | string | null;
    const apiMessage =
      body && typeof body === "object" && typeof body.message === "string"
        ? body.message
        : null;
    if (err.status === 400) {
      return apiMessage ?? "Los datos enviados no son válidos.";
    }
    if (err.status === 404) {
      return "La recepción ya no existe o fue eliminada.";
    }
    if (err.status === 409) {
      return "La recepción ya fue resuelta por otra persona.";
    }
    if (err.status === 401) {
      return "Tu sesión expiró. Volvé a iniciar sesión.";
    }
    return `No se pudo completar la acción (código ${err.status}).`;
  }
  return "Ocurrió un error inesperado. Intentá nuevamente.";
}

/* ------------------------------------------------------------------ */
/* Photo attachment (client-side downscale, no dependencies)           */
/* ------------------------------------------------------------------ */

const PHOTO_MAX_SIDE = 1600;
const PHOTO_JPEG_QUALITY = 0.8;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("read-failed"));
    };
    reader.onerror = () => reject(reader.error ?? new Error("read-failed"));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("decode-failed"));
    image.src = src;
  });
}

/**
 * Reads an image file and returns a JPEG data URL downscaled so its longest
 * side is at most `maxSide` px. Keeps the upload payload small with no new
 * dependencies (canvas only).
 */
async function downscaleImage(
  file: File,
  maxSide = PHOTO_MAX_SIDE,
  quality = PHOTO_JPEG_QUALITY,
): Promise<string> {
  const original = await readFileAsDataUrl(file);
  const image = await loadImage(original);
  const longest = Math.max(image.naturalWidth, image.naturalHeight);
  if (longest === 0) return original;

  const scale = Math.min(1, maxSide / longest);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return original;

  // JPEG has no alpha channel: flatten onto white to avoid black transparency.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);

  return canvas.toDataURL("image/jpeg", quality);
}

type DraftItem = { key: string; inputId: string; quantity: string };
type AdminTab = "pendientes" | "balance" | "resueltas";
type ClientTab = "balance" | "ingresos";

/** Searchable client selector with magnifier icon for large client lists. */
function ClientSearchSelect({
  clients,
  selectedClientId,
  onSelect,
  disabled = false,
}: {
  clients: ClientDTO[];
  selectedClientId: string;
  onSelect: (clientId: string) => void;
  disabled?: boolean;
}) {
  const fieldId = useId();
  const listboxId = `${fieldId}-listbox`;
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const selected = clients.find((c) => c.id === selectedClientId) ?? null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) => c.name.toLowerCase().includes(q));
  }, [clients, search]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const selectClient = (clientId: string) => {
    onSelect(clientId);
    setOpen(false);
    setSearch("");
  };

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor={fieldId} className="mb-1.5 block text-xs font-semibold text-ink-faint">
        Cliente
      </label>
      <div className="relative">
        <span
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
          aria-hidden="true"
        >
          <SearchIcon className="h-4 w-4" />
        </span>
        <input
          id={fieldId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          disabled={disabled}
          value={open ? search : selected?.name ?? ""}
          placeholder={selected?.name ?? "Buscar cliente…"}
          onFocus={() => {
            setOpen(true);
            setSearch("");
          }}
          onClick={() => {
            if (!open) {
              setOpen(true);
              setSearch("");
            }
          }}
          onChange={(e) => {
            setSearch(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              setSearch("");
              e.currentTarget.blur();
            } else if (e.key === "Enter" && open && filtered.length === 1) {
              e.preventDefault();
              selectClient(filtered[0].id);
            }
          }}
          className="op-input w-full pl-9 pr-8"
        />
        {open && search ? (
          <button
            type="button"
            aria-label="Limpiar búsqueda de cliente"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setSearch("")}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-faint transition-colors hover:text-ink"
          >
            <XIcon className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            tabIndex={-1}
            aria-label={open ? "Cerrar lista de clientes" : "Abrir lista de clientes"}
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setOpen((prev) => !prev);
              setSearch("");
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-faint transition-colors hover:text-ink disabled:opacity-50"
          >
            <ChevronDownIcon className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>

      {open && !disabled && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Clientes"
          className="absolute left-0 right-0 z-30 mt-1 max-h-60 overflow-y-auto rounded-lg border border-agro-border bg-card py-1 shadow-card-hover"
        >
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-xs text-ink-soft">Sin clientes que coincidan.</li>
          ) : (
            filtered.map((client) => {
              const isSelected = client.id === selectedClientId;
              return (
                <li key={client.id} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectClient(client.id)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm transition-colors hover:bg-base-subtle ${
                      isSelected ? "bg-base-subtle font-semibold text-ink" : "text-ink-soft"
                    }`}
                  >
                    <span className="truncate">{client.name}</span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function InsumosPage() {
  const toast = useToast();
  const { user, ready } = useAuth();
  const isAdmin = isAdminRole(user?.role);
  const isClient = isClientRole(user?.role);

  const [clients, setClients] = useState<ClientDTO[]>([]);
  const [myClient, setMyClient] = useState<{ id: string; name: string } | null>(null);
  const [inputs, setInputs] = useState<InputDTO[]>([]);
  const [receptions, setReceptions] = useState<ReceptionDTO[]>([]);
  const [stockSummary, setStockSummary] = useState<StockBalanceSummaryItemDTO[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);

  const [selectedClientId, setSelectedClientId] = useState("");
  const [adminTab, setAdminTab] = useState<AdminTab>("pendientes");
  const [clientTab, setClientTab] = useState<ClientTab>("balance");
  const [balanceQuery, setBalanceQuery] = useState("");
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    setStockLoading(true);
    setStockError(null);
    setVersion((v) => v + 1);
  }, []);

  const handleClientSelect = useCallback(
    (clientId: string) => {
      if (!clientId || clientId === selectedClientId) return;
      setStockLoading(true);
      setStockError(null);
      setBalanceQuery("");
      setSelectedClientId(clientId);
    },
    [selectedClientId],
  );

  // Reception detail / validation drawer
  const [selectedReception, setSelectedReception] = useState<ReceptionDTO | null>(null);

  // Create (registrar ingreso) modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createClientId, setCreateClientId] = useState("");
  const [createDate, setCreateDate] = useState("");
  const [draftItems, setDraftItems] = useState<DraftItem[]>([]);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createPhotos, setCreatePhotos] = useState<{ id: string; dataUrl: string; name: string }[]>(
    [],
  );
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const draftKey = useRef(0);
  const nextKey = () => `d${draftKey.current++}`;

  /* ----- Catalogues + receptions ----- */
  useEffect(() => {
    // Wait until the session (and therefore the role) is known, otherwise a
    // PRODUCTOR would fire the admin-only `listClients()` and get a 403.
    if (!ready) return;
    let alive = true;

    const load = async () => {
      if (isClient) {
        // A PRODUCTOR cannot list clients: resolve their own scope instead.
        const [profile, inputList, receptionList] = await Promise.all([
          getMyClient(),
          listInputs(),
          listReceptions(),
        ]);
        if (!alive) return;
        setMyClient({ id: profile.id, name: profile.name });
        setClients([]);
        setInputs(inputList);
        setReceptions(receptionList);
        setSelectedClientId(profile.id);
      } else {
        const [clientList, inputList, receptionList] = await Promise.all([
          listClients(),
          listInputs(),
          listReceptions(),
        ]);
        if (!alive) return;
        setMyClient(null);
        setClients(clientList);
        setInputs(inputList);
        setReceptions(receptionList);
        setSelectedClientId((prev) => prev || clientList[0]?.id || "");
      }
    };

    load()
      .catch((err) => {
        if (alive) setLoadError(describeError(err));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [version, ready, isClient]);

  /* ----- Stock balance for the selected client (auto-scoped for a PRODUCTOR) ----- */
  useEffect(() => {
    if (!ready) return;
    if (!isClient && !selectedClientId) return;
    let alive = true;
    const request = isClient
      ? listStockSummary()
      : listStockSummary(selectedClientId);
    request
      .then((data) => {
        if (alive) setStockSummary(data);
      })
      .catch((err) => {
        if (alive) setStockError(describeError(err));
      })
      .finally(() => {
        if (alive) setStockLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedClientId, version, ready, isClient]);

  const selectedClient = clients.find((c) => c.id === selectedClientId);
  const scopeClientName = isClient ? myClient?.name ?? "Mi cliente" : selectedClient?.name;
  const canCreateReception =
    inputs.length > 0 && (isAdmin ? clients.length > 0 : Boolean(myClient));

  const visibleReceptions = useMemo(
    () =>
      isAdmin
        ? receptions
        : receptions.filter((r) => r.clientId === selectedClientId),
    [isAdmin, receptions, selectedClientId],
  );

  const pendingReceptions = useMemo(
    () => visibleReceptions.filter((r) => r.status === "PENDIENTE_VALIDACION"),
    [visibleReceptions],
  );

  const resolvedReceptions = useMemo(
    () => visibleReceptions.filter((r) => r.status !== "PENDIENTE_VALIDACION"),
    [visibleReceptions],
  );

  const validatedCount = useMemo(
    () => visibleReceptions.filter((r) => r.status === "VALIDADA").length,
    [visibleReceptions],
  );

  const filteredStockSummary = useMemo(() => {
    const q = balanceQuery.trim().toLowerCase();
    if (!q) return stockSummary;
    return stockSummary.filter((row) =>
      [row.inputName, row.unit, STOCK_STATUS_LABELS[row.status]]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [stockSummary, balanceQuery]);

  const clientOptions = clients.map((c) => ({ value: c.id, label: c.name }));
  const inputOptions = inputs.map((i) => ({ value: i.id, label: `${i.name} (${i.unit})` }));

  /* ----- Create modal ----- */
  const openCreate = useCallback(() => {
    const defaultClientId = isAdmin
      ? selectedClientId || clients[0]?.id || ""
      : myClient?.id ?? "";
    setCreateClientId(defaultClientId);
    setCreateDate(new Date().toISOString().slice(0, 10));
    setDraftItems([
      { key: nextKey(), inputId: inputs[0]?.id ?? "", quantity: "" },
    ]);
    setCreateError(null);
    setCreatePhotos([]);
    setPhotoError(null);
    setCreateOpen(true);
  }, [isAdmin, selectedClientId, clients, inputs, myClient]);

  const handlePhotoChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      // Reset the input so removing and re-selecting the same file works.
      event.target.value = "";
      if (files.length === 0) return;

      const remaining = MAX_RECEPTION_PHOTOS - createPhotos.length;
      if (remaining <= 0) {
        setPhotoError(`Podés adjuntar hasta ${MAX_RECEPTION_PHOTOS} fotos por ingreso.`);
        return;
      }

      const invalid = files.some((file) => !file.type.startsWith("image/"));
      if (invalid) {
        setPhotoError("Todos los archivos deben ser imágenes.");
        return;
      }

      const batch = files.slice(0, remaining);
      setPreparingPhoto(true);
      setPhotoError(
        files.length > remaining
          ? `Se adjuntaron las primeras ${remaining} fotos (máximo ${MAX_RECEPTION_PHOTOS}).`
          : null,
      );
      try {
        const processed = await Promise.all(
          batch.map(async (file) => ({
            id: nextKey(),
            dataUrl: await downscaleImage(file),
            name: file.name,
          })),
        );
        setCreatePhotos((prev) => [...prev, ...processed].slice(0, MAX_RECEPTION_PHOTOS));
      } catch {
        setPhotoError("No se pudo procesar alguna imagen. Probá con otro archivo.");
      } finally {
        setPreparingPhoto(false);
      }
    },
    [createPhotos.length],
  );

  const removeCreatePhoto = useCallback((id: string) => {
    setCreatePhotos((prev) => prev.filter((photo) => photo.id !== id));
    setPhotoError(null);
  }, []);

  const updateDraftItem = (key: string, patch: Partial<DraftItem>) => {
    setDraftItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  };

  const addDraftItem = () => {
    const used = new Set(draftItems.map((d) => d.inputId));
    const next = inputs.find((i) => !used.has(i.id));
    setDraftItems((prev) => [
      ...prev,
      { key: nextKey(), inputId: next?.id ?? "", quantity: "" },
    ]);
  };

  const removeDraftItem = (key: string) => {
    setDraftItems((prev) => (prev.length <= 1 ? prev : prev.filter((it) => it.key !== key)));
  };

  const inputOptionsFor = (currentKey: string) => {
    const usedElsewhere = new Set(
      draftItems.filter((d) => d.key !== currentKey).map((d) => d.inputId),
    );
    return inputOptions.map((opt) => ({ ...opt, disabled: usedElsewhere.has(opt.value) }));
  };

  const handleCreate = useCallback(async () => {
    if (creating) return;
    if (!createClientId) {
      setCreateError("Seleccioná un cliente.");
      return;
    }
    if (!createDate) {
      setCreateError("Indicá una fecha.");
      return;
    }
    const complete = draftItems.filter(
      (d) => d.inputId && Number(d.quantity) > 0 && Number.isFinite(Number(d.quantity)),
    );
    if (draftItems.length === 0 || complete.length !== draftItems.length) {
      setCreateError("Completá insumo y cantidad mayor a cero en cada fila.");
      return;
    }
    if (new Set(complete.map((d) => d.inputId)).size !== complete.length) {
      setCreateError(
        isAdmin
          ? "No repitas el mismo insumo en una recepción."
          : "No repitas el mismo insumo en un ingreso.",
      );
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      // An ADMIN registers an already-final ingreso (backend returns VALIDADA);
      // a client-registered one stays PENDIENTE_VALIDACION. Report the real state
      // instead of assuming a pending step.
      const created = await createReception({
        clientId: createClientId,
        date: createDate,
        items: complete.map((d) => ({ inputId: d.inputId, quantity: Number(d.quantity) })),
      });

      // The reception is already created at this point: a failed photo upload
      // must warn without discarding it.
      if (createPhotos.length > 0) {
        let failedPhotos = 0;
        for (let index = 0; index < createPhotos.length; index += 1) {
          try {
            await uploadReceptionPhoto(created.id, createPhotos[index].dataUrl, index);
          } catch {
            failedPhotos += 1;
          }
        }
        if (failedPhotos > 0) {
          toast.error(
            `El ingreso quedó registrado, pero no se pudieron adjuntar ${failedPhotos} foto(s).`,
          );
        }
      }

      if (created.status === "VALIDADA") {
        toast.success(
          "Ingreso registrado y validado",
          "El stock del cliente se actualizó.",
        );
      } else {
        toast.success(
          "Ingreso registrado",
          "Queda pendiente de validación por el administrador.",
        );
      }
      setCreateOpen(false);
      setDraftItems([]);
      setCreatePhotos([]);
      setPhotoError(null);
      refresh();
    } catch (err) {
      const message = describeError(err);
      setCreateError(message);
      toast.error(message);
    } finally {
      setCreating(false);
    }
  }, [creating, createClientId, createDate, draftItems, createPhotos, toast, refresh, isAdmin]);

  /* ----- Tables ----- */
  const balanceColumns: DataTableColumn<StockBalanceSummaryItemDTO>[] = [
    {
      key: "input",
      header: "Insumo",
      render: (row) => <span className="font-medium text-ink">{row.inputName}</span>,
    },
    {
      key: "received",
      header: "Ingresado",
      align: "right",
      render: (row) => (
        <span className="op-num text-ink-soft">
          {numberFmt.format(row.receivedQuantity)}
          <span className="ml-1 text-xs text-ink-faint">{row.unit}</span>
        </span>
      ),
    },
    {
      key: "consumed",
      header: "Consumido",
      align: "right",
      render: (row) => (
        <span className="op-num text-ink-soft">
          {numberFmt.format(row.consumedQuantity)}
          <span className="ml-1 text-xs text-ink-faint">{row.unit}</span>
        </span>
      ),
    },
    {
      key: "available",
      header: "Disponible",
      align: "right",
      render: (row) => (
        <span className="op-num font-semibold text-ink">
          {numberFmt.format(row.availableQuantity)}
          <span className="ml-1 text-xs font-medium text-ink-faint">{row.unit}</span>
        </span>
      ),
    },
    {
      key: "planned",
      header: "Planificado (recetas)",
      align: "right",
      render: (row) => (
        <span className="op-num text-ink-soft">
          {numberFmt.format(row.plannedQuantity)}
          <span className="ml-1 text-xs text-ink-faint">{row.unit}</span>
        </span>
      ),
    },
    {
      key: "balance",
      header: "Balance vs. recetas",
      align: "right",
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-2">
          <span className={`op-num text-xs font-semibold ${varianceTone(row.netVsPlanned)}`}>
            {row.netVsPlanned > 0 ? "+" : ""}
            {numberFmt.format(row.netVsPlanned)} {row.unit}
          </span>
          <StatusBadge status={row.status} map={STOCK_BALANCE_BADGE} />
        </div>
      ),
    },
  ];

  const receptionColumns: DataTableColumn<ReceptionDTO>[] = [
    {
      key: "date",
      header: "Fecha",
      render: (row) => <span className="text-ink">{fmtDate(row.date)}</span>,
    },
    {
      key: "client",
      header: "Cliente",
      render: (row) => <span className="text-ink-soft">{row.clientName}</span>,
    },
    {
      key: "items",
      header: "Insumos",
      align: "center",
      render: (row) => <Badge tone="slate">{row.items.length}</Badge>,
    },
    {
      key: "status",
      header: "Estado",
      align: "right",
      render: (row) => <StatusBadge status={row.status} map={RECEPTION_BADGE} />,
    },
  ];

  const receptionSearchText = (row: ReceptionDTO) =>
    `${row.clientName} ${row.status} ${fmtDate(row.date)}`;
  const balancePage = usePagination(filteredStockSummary);
  const pendingList = useFilteredPagination(pendingReceptions, receptionSearchText);
  const resolvedList = useFilteredPagination(resolvedReceptions, receptionSearchText);
  const receivedList = useFilteredPagination(visibleReceptions, receptionSearchText);

  /* ----- Protagonist metrics (real) ----- */
  const heroMetric = isAdmin ? pendingReceptions.length : visibleReceptions.length;
  const heroMetricLabel = isAdmin ? "Ingresos por validar" : "Movimientos registrados";
  const heroMetricHint = isAdmin
    ? `${visibleReceptions.length} recepciones en total`
    : `${validatedCount} validadas`;

  return (
    <DashboardLayout
      title="Insumos"
      sidebarItems={navItems}
      breadcrumb={
        isAdmin
          ? "Recepción de stock y control de partes"
          : "Ingreso de stock y control de partes"
      }
    >
      {/* Command header */}
      <section className="op-plate mb-5 flex flex-wrap items-end justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <p className="op-label">
            {isAdmin ? "Recepción y control de stock" : "Trazabilidad de tus insumos"}
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink">Insumos</h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-soft">
            {isAdmin
              ? "Stock por cliente, bandeja de ingresos por validar y carga de recepciones."
              : "Registrá los insumos que dejás en el campo y seguí su estado de validación y stock."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="text-right">
            {loading ? (
              <div className="skeleton ml-auto h-8 w-14" aria-hidden="true" />
            ) : (
              <p
                className={`op-num text-3xl font-bold leading-none ${
                  isAdmin && pendingReceptions.length > 0 ? "op-signal-text" : "text-ink"
                }`}
              >
                {heroMetric}
              </p>
            )}
            <p className="op-label mt-1">{heroMetricLabel}</p>
            {!loading && <p className="op-caption mt-0.5">{heroMetricHint}</p>}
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
            <button
              type="button"
              onClick={openCreate}
              disabled={!canCreateReception}
              title={
                !canCreateReception
                  ? isClient
                    ? "Tu usuario debe estar vinculado a un cliente y necesitás insumos cargados."
                    : "Necesitás clientes e insumos cargados para registrar una recepción."
                  : undefined
              }
              className="op-btn op-btn--primary"
            >
              <PlusIcon className="h-4 w-4" />
              Registrar ingreso
            </button>
          </div>
        </div>
      </section>

      {loadError && (
        <Alert tone="error" title="No se pudieron cargar los datos" className="mb-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{loadError}</span>
            <Button variant="secondary" onClick={refresh}>
              Reintentar
            </Button>
          </div>
        </Alert>
      )}

      {!isAdmin && clients.length > 1 && (
        <Alert tone="info" title="Seleccioná un cliente" className="mb-5">
          Tu sesión no está asociada a un único cliente, así que elegí el cliente cuyo
          stock e ingresos querés ver.
        </Alert>
      )}

      {/* Tab selector + active view */}
      {!ready ? (
        <div className="skeleton mb-5 h-11 w-full max-w-md rounded-lg" aria-hidden="true" />
      ) : (
        <>
          <nav aria-label="Secciones de insumos" className="mb-5">
            <div className="inline-flex flex-wrap gap-1 rounded-lg bg-base-subtle p-1 ring-1 ring-inset ring-agro-border">
              {isAdmin ? (
                <>
                  <TabButton
                    active={adminTab === "pendientes"}
                    onClick={() => setAdminTab("pendientes")}
                  >
                    Pendientes de validar
                    <span
                      className={`op-num ml-1.5 rounded-full px-1.5 py-0.5 text-xs font-bold ${
                        adminTab === "pendientes"
                          ? "bg-ink text-card"
                          : "bg-card text-ink-faint ring-1 ring-inset ring-agro-border"
                      }`}
                    >
                      {pendingReceptions.length}
                    </span>
                  </TabButton>
                  <TabButton
                    active={adminTab === "balance"}
                    onClick={() => setAdminTab("balance")}
                  >
                    Balance por cliente
                  </TabButton>
                  <TabButton
                    active={adminTab === "resueltas"}
                    onClick={() => setAdminTab("resueltas")}
                  >
                    Recepciones resueltas
                    <span
                      className={`op-num ml-1.5 rounded-full px-1.5 py-0.5 text-xs font-bold ${
                        adminTab === "resueltas"
                          ? "bg-ink text-card"
                          : "bg-card text-ink-faint ring-1 ring-inset ring-agro-border"
                      }`}
                    >
                      {resolvedReceptions.length}
                    </span>
                  </TabButton>
                </>
              ) : (
                <>
                  <TabButton
                    active={clientTab === "balance"}
                    onClick={() => setClientTab("balance")}
                  >
                    Mi balance
                  </TabButton>
                  <TabButton
                    active={clientTab === "ingresos"}
                    onClick={() => setClientTab("ingresos")}
                  >
                    Mis ingresos
                    <span
                      className={`op-num ml-1.5 rounded-full px-1.5 py-0.5 text-xs font-bold ${
                        clientTab === "ingresos"
                          ? "bg-ink text-card"
                          : "bg-card text-ink-faint ring-1 ring-inset ring-agro-border"
                      }`}
                    >
                      {visibleReceptions.length}
                    </span>
                  </TabButton>
                </>
              )}
            </div>
          </nav>

          {/* Balance de insumos */}
          {((isAdmin && adminTab === "balance") || (!isAdmin && clientTab === "balance")) && (
            <Card className="mb-5">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-agro-border px-5 py-4">
                <div>
                  <h3 className="font-semibold text-ink">
                    {isAdmin ? "Balance de insumos por cliente" : "Mi balance de insumos"}
                  </h3>
                  <p className="text-sm text-ink-soft">
                    Ingresado validado, consumido en partes diarios, disponible y comparación contra recetas activas.
                  </p>
                </div>
                {isAdmin ? (
                  <div className="w-full sm:w-72">
                    <ClientSearchSelect
                      clients={clients}
                      selectedClientId={selectedClientId}
                      onSelect={handleClientSelect}
                      disabled={clients.length === 0}
                    />
                  </div>
                ) : (
                  <Badge tone="green">{scopeClientName ?? "Sin cliente"}</Badge>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agro-border bg-base-subtle/30 px-5 py-3">
                <label className="relative w-full sm:max-w-sm">
                  <span className="sr-only">Buscar insumo en el balance</span>
                  <span
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
                    aria-hidden="true"
                  >
                    <SearchIcon className="h-4 w-4" />
                  </span>
                  <input
                    type="search"
                    value={balanceQuery}
                    onChange={(e) => setBalanceQuery(e.target.value)}
                    placeholder="Buscar insumo…"
                    className="op-input w-full pl-9"
                  />
                </label>
                {!stockLoading && stockSummary.length > 0 && (
                  <p className="op-caption op-num">
                    {filteredStockSummary.length === stockSummary.length
                      ? `${stockSummary.length} ${stockSummary.length === 1 ? "insumo" : "insumos"}`
                      : `${filteredStockSummary.length} de ${stockSummary.length} insumos`}
                  </p>
                )}
              </div>

              {stockError ? (
                <Alert tone="error" title="No se pudo cargar el balance" className="m-5">
                  {stockError}
                </Alert>
              ) : (
                <div className="overflow-hidden rounded-b-card-lg">
                  <DataTable
                    columns={balanceColumns}
                    data={balancePage.rows}
                    rowKey={(row) => row.inputId}
                    loading={stockLoading}
                    skeletonRows={4}
                    emptyState={
                      balanceQuery.trim() && stockSummary.length > 0 ? (
                        <EmptyState
                          icon={<SearchIcon />}
                          title="Sin insumos que coincidan"
                          subtitle={`No encontramos insumos para "${balanceQuery.trim()}".`}
                        />
                      ) : (
                        <EmptyState
                          icon={<InputsIcon />}
                          title="Sin movimientos de insumos para este cliente"
                          subtitle={
                            scopeClientName
                              ? `No hay ingresos, consumos ni recetas activas para ${scopeClientName}.`
                              : "Seleccioná un cliente para ver su balance."
                          }
                        />
                      )
                    }
                  />
                  <Pager {...balancePage} loading={stockLoading} />
                </div>
              )}
            </Card>
          )}

          {/* Validation inbox (ADMIN): only client-registered pendings */}
          {isAdmin && adminTab === "pendientes" && (
            <Card className="overflow-hidden">
              <CardHeader
                title="Bandeja de validación"
                subtitle="Ingresos declarados por los clientes, pendientes de validar."
                action={
                  <Badge tone={pendingReceptions.length > 0 ? "wheat" : "green"}>
                    {pendingReceptions.length} pendientes
                  </Badge>
                }
              />

              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agro-border px-5 py-3">
                <SearchField value={pendingList.query} onChange={pendingList.setQuery} label="Buscar recepción pendiente" placeholder="Buscar cliente, estado o fecha…" />
                <span className="text-sm text-ink-soft">{pendingList.total} pendientes</span>
              </div>

              <DataTable
                columns={receptionColumns}
                data={pendingList.rows}
                rowKey={(row) => row.id}
                onRowClick={setSelectedReception}
                loading={loading}
                skeletonRows={5}
                emptyState={
                  <EmptyState
                    icon={<InboxIcon />}
                    title="Sin ingresos pendientes"
                    subtitle="No hay recepciones de clientes esperando validación."
                  />
                }
              />
              <Pager {...pendingList} loading={loading} />
            </Card>
          )}

          {/* Resolved receptions (ADMIN) */}
          {isAdmin && adminTab === "resueltas" && (
            <Card className="overflow-hidden">
              <CardHeader
                title="Recepciones resueltas"
                subtitle="Ingresos ya validados o rechazados, incluidos los que registra el administrador (se validan al momento)."
              />

              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agro-border px-5 py-3">
                <SearchField value={resolvedList.query} onChange={resolvedList.setQuery} label="Buscar recepción resuelta" placeholder="Buscar cliente, estado o fecha…" />
                <span className="text-sm text-ink-soft">{resolvedList.total} {resolvedList.total === 1 ? "recepción" : "recepciones"}</span>
              </div>

              <DataTable
                columns={receptionColumns}
                data={resolvedList.rows}
                rowKey={(row) => row.id}
                onRowClick={setSelectedReception}
                loading={loading}
                skeletonRows={5}
                emptyState={
                  <EmptyState
                    icon={<InboxIcon />}
                    title="Sin recepciones resueltas"
                    subtitle="Las recepciones validadas o rechazadas aparecerán acá."
                  />
                }
              />
              <Pager {...resolvedList} loading={loading} />
            </Card>
          )}

          {/* Client deliveries (PRODUCTOR) */}
          {!isAdmin && clientTab === "ingresos" && (
            <Card className="overflow-hidden">
              <CardHeader
                title="Mis ingresos"
                subtitle="Estado de cada ingreso que registraste."
                action={
                  <Badge tone={pendingReceptions.length > 0 ? "wheat" : "green"}>
                    {pendingReceptions.length} pendientes
                  </Badge>
                }
              />

              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agro-border px-5 py-3">
                <SearchField value={receivedList.query} onChange={receivedList.setQuery} label="Buscar ingreso" placeholder="Buscar cliente, estado o fecha…" />
                <span className="text-sm text-ink-soft">{receivedList.total} {receivedList.total === 1 ? "ingreso" : "ingresos"}</span>
              </div>

              <DataTable
                columns={receptionColumns}
                data={receivedList.rows}
                rowKey={(row) => row.id}
                onRowClick={setSelectedReception}
                loading={loading}
                skeletonRows={5}
                emptyState={
                  <EmptyState
                    icon={<InboxIcon />}
                    title="Sin ingresos"
                    subtitle="Los ingresos registrados aparecerán acá."
                  />
                }
              />
              <Pager {...receivedList} loading={loading} />
            </Card>
          )}
        </>
      )}

      {/* Detail / resolution drawer */}
      <ReceptionReviewDrawer
        reception={selectedReception}
        canResolve={isAdmin}
        isClientView={!isAdmin}
        onClose={() => setSelectedReception(null)}
        onResolved={refresh}
      />

      {/* Registrar ingreso */}
      <Modal
        open={createOpen}
        onClose={() => (creating ? undefined : setCreateOpen(false))}
        title="Registrar ingreso de insumos"
        subtitle={
          isAdmin
            ? "Como administrador, el ingreso se registra y valida en un solo paso."
            : "Queda pendiente de validación por el administrador."
        }
        widthClass="max-w-2xl"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={creating}>
              Cancelar
            </Button>
            <span
              className="inline-flex"
              title={
                !canCreateReception
                  ? "Necesitás un cliente y al menos un insumo cargado."
                  : undefined
              }
            >
              <Button
                onClick={() => void handleCreate()}
                disabled={creating || !canCreateReception}
              >
                {creating ? "Registrando…" : "Registrar ingreso"}
              </Button>
            </span>
          </div>
        }
      >
        <div className="space-y-4">
          {createError && <Alert tone="error">{createError}</Alert>}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {isAdmin ? (
              <SelectField
                label="Cliente"
                value={createClientId}
                onChange={(e) => setCreateClientId(e.target.value)}
                options={clientOptions}
                placeholder="Seleccioná un cliente"
                disabled={creating || clients.length === 0}
              />
            ) : (
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-ink-faint">
                  Cliente
                </span>
                <p className="rounded-lg border border-agro-border bg-base-subtle/40 px-3 py-2.5 text-sm text-ink">
                  {scopeClientName ?? "Sin cliente"}
                </p>
              </div>
            )}
            <TextField
              label="Fecha"
              type="date"
              value={createDate}
              onChange={(e) => setCreateDate(e.target.value)}
              disabled={creating}
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-sm font-semibold text-ink">Insumos</h4>
              <span
                className="inline-flex"
                title={
                  draftItems.length >= inputs.length
                    ? "Ya agregaste todos los insumos disponibles."
                    : undefined
                }
              >
                <Button
                  variant="secondary"
                  onClick={addDraftItem}
                  disabled={creating || inputs.length === 0 || draftItems.length >= inputs.length}
                >
                  <PlusIcon className="h-4 w-4" />
                  Agregar
                </Button>
              </span>
            </div>

            <ul className="space-y-2">
              {draftItems.map((draft) => (
                <li key={draft.key} className="flex items-end gap-2">
                  <div className="flex-1">
                    <SelectField
                      label="Insumo"
                      value={draft.inputId}
                      onChange={(e) => updateDraftItem(draft.key, { inputId: e.target.value })}
                      options={inputOptionsFor(draft.key)}
                      placeholder="Seleccioná un insumo"
                      disabled={creating}
                    />
                  </div>
                  <div className="w-32">
                    <TextField
                      label="Cantidad"
                      type="number"
                      min="0"
                      step="any"
                      value={draft.quantity}
                      onChange={(e) => updateDraftItem(draft.key, { quantity: e.target.value })}
                      disabled={creating}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeDraftItem(draft.key)}
                    disabled={creating || draftItems.length <= 1}
                    title={
                      draftItems.length <= 1
                        ? "Debe quedar al menos un insumo."
                        : "Quitar insumo"
                    }
                    className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-agro-border text-ink-soft transition-colors hover:bg-base-subtle hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <XIcon className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-ink-faint">
              Fotos del remito (opcional · hasta {MAX_RECEPTION_PHOTOS})
            </span>
            {createPhotos.length > 0 && (
              <ul className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {createPhotos.map((photo, index) => (
                  <li
                    key={photo.id}
                    className="flex items-center gap-3 rounded-lg border border-agro-border bg-base-subtle/40 p-2.5"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.dataUrl}
                      alt={`Vista previa ${index + 1}`}
                      className="h-16 w-20 shrink-0 rounded-md border border-agro-border object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-ink">{photo.name}</p>
                      <p className="mt-0.5 text-[11px] text-ink-soft">Foto {index + 1}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeCreatePhoto(photo.id)}
                      disabled={creating || preparingPhoto}
                      title="Quitar foto"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-agro-border text-ink-soft transition-colors hover:bg-base-subtle hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <XIcon className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {createPhotos.length < MAX_RECEPTION_PHOTOS && (
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-agro-border bg-base-subtle/30 px-4 py-4 text-sm font-medium text-ink-soft transition-colors hover:border-agro-border-strong hover:text-ink">
                <CameraIcon className="h-5 w-5" />
                {preparingPhoto
                  ? "Procesando imágenes…"
                  : createPhotos.length === 0
                    ? "Adjuntar fotos"
                    : `Agregar más fotos (${createPhotos.length}/${MAX_RECEPTION_PHOTOS})`}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(event) => void handlePhotoChange(event)}
                  disabled={creating || preparingPhoto}
                />
              </label>
            )}
            {photoError && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-agro-earth-dark">
                {photoError}
              </p>
            )}
          </div>
        </div>
      </Modal>
    </DashboardLayout>
  );
}
