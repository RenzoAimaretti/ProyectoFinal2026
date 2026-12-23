export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:3001";

/**
 * Resolves a server-relative asset path against the API base. Absolute URLs and
 * `data:`/`blob:` URLs are returned unchanged. It adds no credentials, so it is
 * only for public paths: reception photos are protected and are fetched with
 * `downloadReceptionPhoto` instead.
 */
export function assetUrl(url: string): string {
  if (!url) return url;
  if (
    /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(url) ||
    url.startsWith("data:") ||
    url.startsWith("blob:")
  ) {
    return url;
  }
  return `${API_BASE}${url.startsWith("/") ? "" : "/"}${url}`;
}

/* ------------------------------------------------------------------ */
/* Auth session (client-side, localStorage)                            */
/* ------------------------------------------------------------------ */

export const TOKEN_KEY = "agro_token";
export const USER_KEY = "agro_user";
export const REFRESH_KEY = "agro_refresh";

export type AuthUser = {
  id: string;
  email: string;
  role: string;
  tenantId: string | null;
  firmaId: string | null;
  /**
   * Present after a client is provisioned with a generated password. The user
   * must go through `/onboarding` before reaching any dashboard route.
   */
  mustChangePassword?: boolean;
};

export type AuthResponse = {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
};

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function getToken(): string | null {
  if (!canUseStorage()) return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): AuthUser | null {
  if (!canUseStorage()) return null;
  const raw = window.localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function setAuth(accessToken: string, refreshToken: string, user: AuthUser): void {
  if (!canUseStorage()) return;
  window.localStorage.setItem(TOKEN_KEY, accessToken);
  window.localStorage.setItem(REFRESH_KEY, refreshToken);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

/**
 * Merges a partial update into the persisted session user (localStorage).
 * Returns the updated user, or null when there is no local session.
 */
export function updateStoredUser(partial: Partial<AuthUser>): AuthUser | null {
  const current = getStoredUser();
  if (!current) return null;
  const next: AuthUser = { ...current, ...partial };
  if (canUseStorage()) {
    window.localStorage.setItem(USER_KEY, JSON.stringify(next));
  }
  return next;
}

export function clearAuth(): void {
  if (!canUseStorage()) return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
  window.localStorage.removeItem(USER_KEY);
}

/** Clears the session and sends the user back to the login screen. */
export function handleUnauthorized(): void {
  clearAuth();
  if (typeof window !== "undefined" && window.location.pathname !== "/login") {
    window.location.href = "/login";
  }
}

/* ------------------------------------------------------------------ */
/* HTTP layer                                                          */
/* ------------------------------------------------------------------ */

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly body: unknown;

  constructor(status: number, message: string, body: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
    if (body && typeof body === "object" && "code" in body) {
      const code = (body as { code?: unknown }).code;
      if (typeof code === "string") this.code = code;
    }
  }
}

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

type RequestOptions = { redirectOn401?: boolean };

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  opts: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload: string | undefined;
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: payload,
    cache: "no-store",
  });

  if (res.status === 401 && opts.redirectOn401 !== false) {
    handleUnauthorized();
  }

  if (!res.ok) {
    const errorBody = await parseBody(res);
    throw new ApiError(res.status, `${method} ${path} -> ${res.status}`, errorBody);
  }

  if (res.status === 204) return undefined as unknown as T;

  const data = await parseBody(res);
  return data as T;
}

export async function apiGet<T>(path: string): Promise<T> {
  return request<T>("GET", path);
}

export async function apiPost<T>(
  path: string,
  body?: unknown,
  opts: RequestOptions = {},
): Promise<T> {
  return request<T>("POST", path, body ?? {}, opts);
}

export async function apiPut<T>(path: string, body?: unknown): Promise<T> {
  return request<T>("PUT", path, body ?? {});
}

export async function apiPatch<T>(path: string, body?: unknown): Promise<T> {
  return request<T>("PATCH", path, body ?? {});
}

export function updatePayment<T>(id: string, body: { amount?: number; date?: string; method?: string; notes?: string | null; invoiceId?: string | null }): Promise<T> {
  return apiPatch<T>(`/payments/${encodeURIComponent(id)}`, body);
}

export function setInstrumentPayment<T>(kind: "cheques" | "echeqs", id: string, paymentId: string | null): Promise<T> {
  return apiPatch<T>(`/${kind}/${encodeURIComponent(id)}/payment`, { paymentId });
}

export async function apiDelete<T>(path: string): Promise<T> {
  return request<T>("DELETE", path);
}

/* Suppliers belong to the tenant; outgoing payments belong to the current firma. */
export type SupplierDTO = { id: string; name: string; cuit: string | null; phone: string | null; email: string | null; active: boolean };
export type SupplierInput = { name: string; cuit?: string | null; phone?: string | null; email?: string | null };
export type OutgoingPaymentMethod = "EFECTIVO" | "TRANSFERENCIA" | "CHEQUE" | "ECHEQ";
export type OutgoingPaymentDTO = { id: string; supplierId: string; date: string; amount: number; method: OutgoingPaymentMethod; notes: string | null };
export type OutgoingPaymentInput = { supplierId: string; date: string; amount: number; method: OutgoingPaymentMethod; notes?: string | null };
export const listSuppliers = (): Promise<SupplierDTO[]> => apiGet("/suppliers");
export const createSupplier = (body: SupplierInput): Promise<SupplierDTO> => apiPost("/suppliers", body);
export const updateSupplier = (id: string, body: SupplierInput): Promise<SupplierDTO> => apiPatch(`/suppliers/${encodeURIComponent(id)}`, body);
export const deactivateSupplier = (id: string): Promise<SupplierDTO> => apiPatch(`/suppliers/${encodeURIComponent(id)}/deactivate`);
export const listOutgoingPayments = (): Promise<OutgoingPaymentDTO[]> => apiGet("/outgoing-payments");
export const createOutgoingPayment = (body: OutgoingPaymentInput): Promise<OutgoingPaymentDTO> => apiPost("/outgoing-payments", body);
export const setEcheqOutgoingPayment = (id: string, outgoingPaymentId: string): Promise<unknown> =>
  apiPatch(`/echeqs/${encodeURIComponent(id)}/outgoing-payment`, { outgoingPaymentId });

/* ------------------------------------------------------------------ */
/* Auth endpoints                                                      */
/* ------------------------------------------------------------------ */

export async function login(email: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new ApiError(res.status, `POST /auth/login -> ${res.status}`, await parseBody(res));
  }

  const data = (await res.json()) as AuthResponse;
  setAuth(data.accessToken, data.refreshToken, data.user);
  return data;
}

export function logout(): void {
  clearAuth();
}

/* ------------------------------------------------------------------ */
/* Daily reports (partes de trabajo)                                   */
/* ------------------------------------------------------------------ */

export type DailyReportStatus = "PENDIENTE_APROBACION" | "APROBADO" | "RECHAZADO";

export const DAILY_REPORT_STATUS_LABELS: Record<DailyReportStatus, string> = {
  PENDIENTE_APROBACION: "Pendiente de aprobación",
  APROBADO: "Aprobado",
  RECHAZADO: "Rechazado",
};

export type DailyReportItemDTO = {
  id: string;
  inputId: string;
  inputName: string;
  quantity: number;
  unit: string;
};

export type DailyReportDTO = {
  id: string;
  companyId: string;
  companyName: string;
  operatorId: string;
  operatorName: string;
  taskId: string;
  laborTypeId: string;
  laborTypeName: string;
  laborKind?: LaborKind;
  lotId: string;
  lotName: string;
  farmName: string;
  clientName: string;
  date: string;
  hectares: number;
  hours: number;
  crop?: string | null;
  campaign?: string | null;
  harvestedKg?: number | null;
  status: DailyReportStatus;
  rejectionReason: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  approvedByName: string | null;
  createdAt: string;
  updatedAt: string;
  items: DailyReportItemDTO[];
};

/**
 * A daily report photo. `url` is an authenticated server route
 * (`/daily-reports/:id/photos/:photoId/file`); fetch it with
 * `downloadDailyReportPhoto`, never as a plain `<img src>` (R008).
 */
export type PhotoDTO = {
  id: string;
  entityType: string;
  entityId: string;
  url: string;
  orderIndex: number;
  createdAt: string;
};

export function listDailyReports(): Promise<DailyReportDTO[]> {
  return apiGet<DailyReportDTO[]>("/daily-reports");
}

export function getDailyReport(id: string): Promise<DailyReportDTO> {
  return apiGet<DailyReportDTO>(`/daily-reports/${id}`);
}

export function approveDailyReport(id: string): Promise<DailyReportDTO> {
  return apiPost<DailyReportDTO>(`/daily-reports/${id}/approve`, {});
}

export function rejectDailyReport(id: string, reason: string): Promise<DailyReportDTO> {
  return apiPost<DailyReportDTO>(`/daily-reports/${id}/reject`, { reason });
}

export function listDailyReportPhotos(id: string): Promise<PhotoDTO[]> {
  return apiGet<PhotoDTO[]>(`/daily-reports/${id}/photos`);
}

/* ------------------------------------------------------------------ */
/* Backend DTOs (Prisma serializado) — kept for backward compatibility */
/* ------------------------------------------------------------------ */

export type FarmDTO = {
  id: string;
  companyId: string;
  /** Owning client of the farm; present on tenant-wide reads. */
  clientId?: string;
  /** Human name of the owning client, enriched by the backend list. */
  clientName?: string | null;
  name: string;
  location: string | null;
  surface: number;
};

import type { GeoJsonPolygon, LotState } from "@/lib/geo-types";

export type { GeoJsonPolygon, LotState } from "@/lib/geo-types";

export type LotDTO = {
  id: string;
  farmId: string;
  name: string;
  coords: string | null;
  /** GeoJSON polygon, or null until the lot has been delimited. */
  polygon: GeoJsonPolygon | null;
  area: number;
  crop?: string | null;
  campaign?: string | null;
  active: boolean;
  state: LotState;
};

/**
 * Semantic class of a labour. `OTRO` means unclassified: the map colour for a lot
 * must not guess from the labour's name, which the tenant can rename.
 */
export type LaborKind =
  | "SIEMBRA"
  | "PULVERIZACION"
  | "FERTILIZACION"
  | "COSECHA"
  | "OTRO";

export type LaborTypeDTO = {
  id: string;
  name: string;
  description: string | null;
  requiresPrescription?: boolean;
  /**
   * Always present: the column is NOT NULL with a default, so a missing value
   * here is a wiring bug and is typed as one instead of a silent fallback.
   */
  kind: LaborKind;
};

export type TaskOperatorDTO = {
  id: string;
  name: string | null;
};

export type TaskDTO = {
  id: string;
  lotId: string;
  laborTypeId: string;
  status: "PENDIENTE" | "EN_PROGRESO" | "FINALIZADA" | "CANCELADA";
  startedAt: string | null;
  finishedAt: string | null;
  /**
   * Enriched by `GET /tasks` and `GET /tasks/:id`. Optional so the UI keeps
   * working against an older backend that does not return it yet.
   */
  prescriptionStatus?: PrescriptionStatus;
  /**
   * Enriched by `GET /tasks`. Optional so the UI keeps working against an
   * older backend and can fall back to the lot/farm/labor-type catalogues.
   */
  lotName?: string | null;
  farmName?: string | null;
  laborTypeName?: string | null;
  operators?: TaskOperatorDTO[] | null;
};

/* ------------------------------------------------------------------ */
/* Tasks                                                               */
/* ------------------------------------------------------------------ */

export type CreateTaskBody = {
  lotId: string;
  laborTypeId: string;
  /** ISO timestamp built from the chosen date + time. */
  startedAt: string;
  /** Original recipe from a double-hit alert, used to preload the new one. */
  sourceRecipeId?: string;
  /** Operator assigned atomically when the task is created. */
  operatorId?: string;
};

export type UpdateTaskBody = {
  status?: TaskDTO["status"];
  startedAt?: string;
  finishedAt?: string;
  lotId?: string;
  laborTypeId?: string;
  /** `null` clears the assigned operator. */
  operatorId?: string | null;
};

export function listTasks(): Promise<TaskDTO[]> {
  return apiGet<TaskDTO[]>("/tasks");
}

export function createTask(body: CreateTaskBody): Promise<TaskDTO> {
  return apiPost<TaskDTO>("/tasks", body);
}

export function updateTask(id: string, body: UpdateTaskBody): Promise<TaskDTO> {
  return apiPut<TaskDTO>(`/tasks/${encodeURIComponent(id)}`, body);
}

export function deleteTask(id: string): Promise<{ message: string }> {
  return apiDelete<{ message: string }>(`/tasks/${encodeURIComponent(id)}`);
}

/** Assigns an operator to a task (`POST /tasks/:id/:operatorId`). */
export function assignTaskOperator(
  taskId: string,
  operatorId: string,
): Promise<{ message: string }> {
  return apiPost<{ message: string }>(
    `/tasks/${encodeURIComponent(taskId)}/${encodeURIComponent(operatorId)}`,
    {},
  );
}

/* ------------------------------------------------------------------ */
/* Task types, farms and lots                                          */
/* ------------------------------------------------------------------ */

export function listLaborTypes(): Promise<LaborTypeDTO[]> {
  return apiGet<LaborTypeDTO[]>("/labor-types");
}

export function createLaborType(body: { name: string; description?: string; kind?: LaborKind }): Promise<LaborTypeDTO> {
  return apiPost<LaborTypeDTO>("/labor-types", body);
}

export function updateLaborType(id: string, body: { name?: string; description?: string; kind?: LaborKind }): Promise<LaborTypeDTO> {
  return apiPut<LaborTypeDTO>(`/labor-types/${encodeURIComponent(id)}`, body);
}

export function listLaborTypeCategories(id: string): Promise<InputCategoryDTO[]> {
  return apiGet<InputCategoryDTO[]>(`/labor-types/${encodeURIComponent(id)}/categories`);
}

export function replaceLaborTypeCategories(id: string, categoryIds: string[]): Promise<InputCategoryDTO[]> {
  return apiPut<InputCategoryDTO[]>(`/labor-types/${encodeURIComponent(id)}/categories`, { categoryIds });
}

export function listFarms(): Promise<FarmDTO[]> {
  return apiGet<FarmDTO[]>("/farms");
}

export function listLots(): Promise<LotDTO[]> {
  return apiGet<LotDTO[]>("/lots");
}

export type MachineDTO = {
  id: string;
  companyId: string;
  name: string;
  brand: string | null;
  type?: string | null;
  status: "ACTIVA" | "MANTENIMIENTO" | "FUERA_SERVICIO";
};

export type LivestockDTO = {
  id: string;
  companyId: string;
  lotId: string | null;
  tagNumber: string;
  species: string;
  breed: string | null;
  sex: string;
  birthDate: string | null;
  status: "ACTIVO" | "VENDIDO" | "MUERTO" | "ENFERMO";
};

export type LivestockEventDTO = {
  id: string;
  livestockId: string;
  type: "VACUNACION" | "TRATAMIENTO" | "CASTRACION" | "INSEMINACION" | "PARTO" | "ENFERMEDAD";
  observations: string | null;
  eventDate: string;
};

export type WeightRecordDTO = {
  id: string;
  livestockId: string;
  weight: number;
  measuredAt: string;
};

/* ------------------------------------------------------------------ */
/* Inputs catalogue (insumos)                                          */
/* ------------------------------------------------------------------ */

export type InputDTO = {
  id: string;
  name: string;
  unit: string;
  categoryId: string;
};

export function listInputs(): Promise<InputDTO[]> {
  return apiGet<InputDTO[]>("/inputs");
}

export type InputCategoryDTO = { id: string; name: string; active: boolean };

export function listInputCategories(): Promise<InputCategoryDTO[]> {
  return apiGet<InputCategoryDTO[]>("/input-categories");
}

export function createInputCategory(body: { name: string }): Promise<InputCategoryDTO> {
  return apiPost<InputCategoryDTO>("/input-categories", body);
}

export function updateInputCategory(id: string, body: { name?: string; active?: boolean }): Promise<InputCategoryDTO> {
  return apiPut<InputCategoryDTO>(`/input-categories/${encodeURIComponent(id)}`, body);
}

export function deleteInputCategory(id: string): Promise<{ message: string }> {
  return apiDelete<{ message: string }>(`/input-categories/${encodeURIComponent(id)}`);
}

/* ------------------------------------------------------------------ */
/* Clients (clientes / productores)                                    */
/* ------------------------------------------------------------------ */

export type ClientDTO = {
  id: string;
  name: string;
  cuit: string | null;
  active: boolean;
  /** Extra fields present in the Prisma record; optional for compatibility. */
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  address?: string | null;
};

export function listClients(): Promise<ClientDTO[]> {
  return apiGet<ClientDTO[]>("/clients");
}

/* ------------------------------------------------------------------ */
/* Client onboarding (POST /clients, /clients/me)                      */
/* ------------------------------------------------------------------ */

// No hardcoded default client password: the backend generates one per client
// (or reads CLIENT_DEFAULT_PASSWORD) and returns it from POST /clients.

export type ClientProfileLotDTO = {
  id: string;
  name: string;
  area: number;
  coords: string | null;
};

export type ClientProfileFarmDTO = {
  id: string;
  name: string;
  location: string | null;
  surface: number;
  lots: ClientProfileLotDTO[];
};

/** Shape returned by `GET /clients/me` and `PUT /clients/me`. */
export type ClientProfileDTO = {
  id: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  farms: ClientProfileFarmDTO[];
};

export type CreateClientLot = {
  name: string;
  area: number;
  coords?: string | null;
};

export type CreateClientBody = {
  email: string;
  firstName: string;
  lastName: string;
  farmName: string;
  lots: CreateClientLot[];
  /** When omitted, the backend assigns the generic client password. */
  password?: string;
  phone?: string | null;
  address?: string | null;
};

/** Shape returned by `POST /clients`; includes the effective password. */
export type CreateClientResult = {
  id: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  phone: string | null;
  address: string | null;
  farms: ClientProfileFarmDTO[];
  lots: ClientProfileLotDTO[];
  password: string;
};

export type UpdateMyClientBody = {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  address?: string | null;
};

/** ADMIN/SUPERVISOR: provisions a client, its productor user, farm and lots. */
export function createClientWithAccess(
  body: CreateClientBody,
): Promise<CreateClientResult> {
  return apiPost<CreateClientResult>("/clients", body);
}

/** Resolves the profile of the client linked to the authenticated user. */
export function getMyClient(): Promise<ClientProfileDTO> {
  return apiGet<ClientProfileDTO>("/clients/me");
}

/** Updates the authenticated client's own contact profile. */
export function updateMyClient(body: UpdateMyClientBody): Promise<ClientProfileDTO> {
  return apiPut<ClientProfileDTO>("/clients/me", body);
}

/**
 * Changes the authenticated user's password. A wrong current password returns
 * 401, so this call must NOT trigger the global sign-out redirect.
 */
export function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<{ message: string }> {
  return apiPost<{ message: string }>(
    "/auth/change-password",
    { currentPassword, newPassword },
    { redirectOn401: false },
  );
}

/* ------------------------------------------------------------------ */
/* Receptions (recepciones de insumos)                                 */
/* ------------------------------------------------------------------ */

export type ReceptionStatus = "PENDIENTE_VALIDACION" | "VALIDADA" | "RECHAZADA";

export const RECEPTION_STATUS_LABELS: Record<ReceptionStatus, string> = {
  PENDIENTE_VALIDACION: "Pendiente de validación",
  VALIDADA: "Validada",
  RECHAZADA: "Rechazada",
};

export type ReceptionItemDTO = {
  id: string;
  inputId: string;
  inputName: string;
  /** Expected quantity declared when the reception was created. */
  quantity: number;
  /** Quantity agreed by the administrator; null while pending. */
  validatedQuantity: number | null;
  /** Shortage (negative) or surplus (positive); null while pending. */
  variance: number | null;
  unit: string;
};

export type ReceptionPhotoDTO = {
  id: string;
  /**
   * Authenticated server route (`/receptions/:id/photos/:photoId/file`); fetch
   * it with `downloadReceptionPhoto`, never as a plain `<img src>`. A local
   * `data:` or `blob:` preview is shown as is.
   */
  url: string;
  orderIndex: number;
  entityType?: string;
  entityId?: string;
  createdAt?: string;
};

export type ReceptionDTO = {
  id: string;
  clientId: string;
  clientName: string;
  date: string;
  status: ReceptionStatus;
  rejectionReason: string | null;
  validatedAt: string | null;
  createdAt: string;
  items: ReceptionItemDTO[];
  /** Photos attached to the reception. Optional for backward compatibility. */
  photos?: ReceptionPhotoDTO[];
};

export type CreateReceptionBody = {
  clientId: string;
  date: string;
  items: { inputId: string; quantity: number }[];
};

export type ValidateReceptionItem = {
  inputId: string;
  validatedQuantity: number;
};

export function listReceptions(): Promise<ReceptionDTO[]> {
  return apiGet<ReceptionDTO[]>("/receptions");
}

export function getReception(id: string): Promise<ReceptionDTO> {
  return apiGet<ReceptionDTO>(`/receptions/${id}`);
}

export function createReception(body: CreateReceptionBody): Promise<ReceptionDTO> {
  return apiPost<ReceptionDTO>("/receptions", body);
}

export function validateReception(
  id: string,
  items: ValidateReceptionItem[],
): Promise<ReceptionDTO> {
  return apiPost<ReceptionDTO>(`/receptions/${id}/validate`, { items });
}

export function rejectReception(id: string, reason: string): Promise<ReceptionDTO> {
  return apiPost<ReceptionDTO>(`/receptions/${id}/reject`, { reason });
}

/** Attaches a compressed image (data URL) to a reception. */
export function uploadReceptionPhoto(
  id: string,
  dataUrl: string,
  orderIndex?: number,
): Promise<ReceptionPhotoDTO> {
  return apiPost<ReceptionPhotoDTO>(`/receptions/${id}/photos`, {
    dataUrl,
    orderIndex,
  });
}

export function listReceptionPhotos(id: string): Promise<ReceptionPhotoDTO[]> {
  return apiGet<ReceptionPhotoDTO[]>(`/receptions/${id}/photos`);
}

/* ------------------------------------------------------------------ */
/* Stock                                                               */
/* ------------------------------------------------------------------ */

export type StockDTO = {
  id: string;
  clientId: string;
  inputId: string;
  inputName: string;
  unit: string;
  quantity: number;
};

/** Derived stock level: below the campaign target, on target, or above it. */
export type StockStatus = "FALTANTE" | "OK" | "SOBRANTE";

export const STOCK_STATUS_LABELS: Record<StockStatus, string> = {
  FALTANTE: "Faltante",
  OK: "OK",
  SOBRANTE: "Sobrante",
};

export function listStock(clientId?: string): Promise<StockDTO[]> {
  const query = clientId ? `?clientId=${encodeURIComponent(clientId)}` : "";
  return apiGet<StockDTO[]>(`/stock${query}`);
}

export type StockBalanceSummaryItemDTO = {
  inputId: string;
  inputName: string;
  unit: string;
  receivedQuantity: number;
  consumedQuantity: number;
  availableQuantity: number;
  plannedQuantity: number;
  netVsPlanned: number;
  status: StockStatus;
};

export function listStockSummary(
  clientId?: string,
): Promise<StockBalanceSummaryItemDTO[]> {
  const query = clientId ? `?clientId=${encodeURIComponent(clientId)}` : "";
  return apiGet<StockBalanceSummaryItemDTO[]>(`/stock/summary${query}`);
}

/* ------------------------------------------------------------------ */
/* Recipes (recetas / órdenes de aplicación)                           */
/* ------------------------------------------------------------------ */

export type RecipeStatus = "ACTIVA" | "ARCHIVADA";

export const RECIPE_STATUS_LABELS: Record<RecipeStatus, string> = {
  ACTIVA: "Activa",
  ARCHIVADA: "Archivada",
};

/**
 * How a row dose is expressed. Mirrors the backend `DosageBasis` enum.
 * `POR_HECTAREA`: the dose is the amount per hectare.
 * `CONCENTRACION`: the dose is the amount per 100 L of water, so a 1% v/v mix
 * is entered as `1`.
 */
export type DosageBasis = "POR_HECTAREA" | "CONCENTRACION";

export const DOSAGE_BASIS_VALUE_LIST: readonly DosageBasis[] = [
  "POR_HECTAREA",
  "CONCENTRACION",
];

export const DOSAGE_BASIS_LABELS: Record<DosageBasis, string> = {
  POR_HECTAREA: "Por hectárea",
  CONCENTRACION: "Concentración (por 100 L de agua)",
};

/**
 * A recipe row as returned by the reads. `dosageBasis`, `id` and `recipeId` are
 * additive fields of the new prescription endpoints. `unit` is normalised by the
 * server to a rate (`<base>/ha` or `<base>/100 L`). `total`, `perHectare` and
 * `per100L` are the three faces of the same amount (decision 14) and are present
 * only on `GET /recipes/:id` when the lot area is known.
 */
export type RecipeItemDTO = {
  id: string;
  recipeId: string;
  inputId: string;
  inputName: string | null;
  dose: number;
  dosageBasis: DosageBasis;
  unit: string | null;
  loadOrder: number;
  /** Computed total amount for the whole lot, in the row's base unit. */
  total?: number;
  /** The same amount expressed per hectare. Detail read only. */
  perHectare?: number;
  /** The same amount expressed per 100 L of caldo. Detail read only. */
  per100L?: number;
};

/**
 * A recipe record. The list read (`GET /recipes?lotId=`) deliberately does NOT
 * carry the lot area, so it has no computed totals.
 */
export type RecipeDTO = {
  id: string;
  lotId: string;
  taskId: string | null;
  date: string;
  status: RecipeStatus;
  pest: string | null;
  crop: string | null;
  observations: string | null;
  sprayVolume: number;
  sprayVolumeUnit: string;
  reapplicationIntervalDays: number | null;
  reapplicationDate: string | null;
  createdAt: string;
  updatedAt: string;
  items: RecipeItemDTO[];
};

/**
 * Single-recipe read (`GET /recipes/:id`): the recipe plus the lot area and the
 * computed totals it carries. `caldoTotal` and each item `total` are absent when
 * the lot area is unknown.
 */
export type RecipeDetailDTO = RecipeDTO & {
  lotArea?: number;
  caldoTotal?: number;
};

export function listRecipesByLot(lotId: string): Promise<RecipeDTO[]> {
  return apiGet<RecipeDTO[]>(`/recipes?lotId=${encodeURIComponent(lotId)}`);
}

/** Reads one prescription with its lot area and computed totals. */
export function getRecipe(id: string): Promise<RecipeDetailDTO> {
  return apiGet<RecipeDetailDTO>(`/recipes/${encodeURIComponent(id)}`);
}

export type RecipeItemInputBody = {
  inputId: string;
  dose: number;
  dosageBasis: DosageBasis;
  unit?: string;
  loadOrder: number;
};

/** Body of `POST /recipes`. Creating a prescription flips the task to CON_RECETA. */
export type CreateRecipeBody = {
  taskId: string;
  date: string;
  pest?: string;
  crop?: string;
  observations?: string;
  sprayVolume: number;
  sprayVolumeUnit: string;
  reapplicationIntervalDays?: number | null;
  reapplicationDate?: string | null;
  items: RecipeItemInputBody[];
};

/** Body of `PUT /recipes/:id`: the task link is fixed at creation. */
export type UpdateRecipeBody = Omit<CreateRecipeBody, "taskId">;

export function createRecipe(body: CreateRecipeBody): Promise<RecipeDetailDTO> {
  return apiPost<RecipeDetailDTO>("/recipes", body);
}

/** Edits a prescription. Returns 409 when its task has already started. */
export function updateRecipe(
  id: string,
  body: UpdateRecipeBody,
): Promise<RecipeDetailDTO> {
  return apiPut<RecipeDetailDTO>(`/recipes/${encodeURIComponent(id)}`, body);
}

/* ------------------------------------------------------------------ */
/* Prescriptions (recetas fitosanitarias — agronomist inbox)           */
/* ------------------------------------------------------------------ */

/**
 * Orthogonal to the execution `TaskStatus`: whether the task needs a
 * prescription and, if so, whether it already has one.
 */
export type PrescriptionStatus = "NO_REQUIERE" | "SIN_RECETA" | "CON_RECETA";

export const PRESCRIPTION_STATUS_LABELS: Record<PrescriptionStatus, string> = {
  NO_REQUIERE: "No requiere receta",
  SIN_RECETA: "Sin receta",
  CON_RECETA: "Con receta",
};

/** Editable snapshot of the recipe that triggered a re-application task. */
export type SourceRecipePrefillDTO = {
  id: string;
  date: string;
  pest: string | null;
  crop: string | null;
  observations: string | null;
  sprayVolume: number;
  sprayVolumeUnit: string;
  items: Array<{
    inputId: string;
    dose: number;
    dosageBasis: DosageBasis;
    unit: string | null;
    loadOrder: number;
  }>;
};

/**
 * One row of `GET /prescriptions/pending`: a task still waiting for its
 * prescription, enriched with the display names the console renders.
 */
export type PendingPrescriptionTaskDTO = {
  id: string;
  lotId: string;
  lotName: string;
  farmName: string;
  /** Task-lot surface in hectares; the editor computes the caldo live from it. */
  lotArea: number;
  laborTypeId: string;
  laborTypeName: string;
  status: TaskDTO["status"];
  startedAt: string | null;
  prescriptionStatus: PrescriptionStatus;
  /** Original recipe linked from a double-hit alert, when the task has one. */
  sourceRecipe?: SourceRecipePrefillDTO | null;
};

/** Reads the agronomist inbox (`GET /prescriptions/pending`). */
export function listPendingPrescriptions(): Promise<PendingPrescriptionTaskDTO[]> {
  return apiGet<PendingPrescriptionTaskDTO[]>("/prescriptions/pending");
}

export type ReapplicationAlertUrgency = "OVERDUE" | "DUE_TODAY" | "UPCOMING";

export type ReapplicationAlertDTO = {
  recipeId: string;
  taskId: string | null;
  laborTypeId: string | null;
  laborTypeName: string | null;
  lotId: string;
  lotName: string;
  farmName: string;
  clientName: string;
  crop: string | null;
  pest: string | null;
  observations: string | null;
  recipeDate: string;
  targetDate: string;
  reapplicationIntervalDays: number | null;
  daysRemaining: number;
  urgency: ReapplicationAlertUrgency;
  isDue: boolean;
};

/** Reads active re-application / doble golpe alerts (`GET /prescriptions/alerts`). */
export function listReapplicationAlerts(): Promise<ReapplicationAlertDTO[]> {
  return apiGet<ReapplicationAlertDTO[]>("/prescriptions/alerts");
}

/* ------------------------------------------------------------------ */
/* Machine activities (actividades de maquinaria)                      */
/* ------------------------------------------------------------------ */

export type MachineActivityType = "COMBUSTIBLE" | "MANTENIMIENTO" | "REPARACION" | "USO_CAMPO";

export const MACHINE_ACTIVITY_TYPE_LABELS: Record<MachineActivityType, string> = {
  COMBUSTIBLE: "Combustible",
  MANTENIMIENTO: "Mantenimiento preventivo",
  REPARACION: "Mantenimiento correctivo",
  USO_CAMPO: "Uso en campo",
};

export type MachineStatus = "ACTIVA" | "MANTENIMIENTO" | "FUERA_SERVICIO";

export const MACHINE_STATUS_LABELS: Record<MachineStatus, string> = {
  ACTIVA: "Activa",
  MANTENIMIENTO: "En mantenimiento",
  FUERA_SERVICIO: "Fuera de servicio",
};

export type MachineActivityDTO = {
  id: string;
  machineId: string;
  companyId: string;
  type: MachineActivityType;
  fuelMovement?: "INCOME" | "CONSUMPTION" | null;
  date: string;
  liters: number | null;
  receipt: string | null;
  hasReceipt?: boolean;
  cost: number | null;
  spareParts: string | null;
  usageHours: number | null;
  hectares: number | null;
  observations: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CreateMachineActivityBody = {
  machineId: string;
  type: MachineActivityType;
  fuelMovement?: "INCOME" | "CONSUMPTION";
  date: string;
  liters?: number | null;
  receipt?: string | null;
  cost?: number | null;
  spareParts?: string | null;
  usageHours?: number | null;
  hectares?: number | null;
  observations?: string | null;
};

export function listMachineActivities(): Promise<MachineActivityDTO[]> {
  return apiGet<MachineActivityDTO[]>("/machine-activities");
}

export type MachineUsageDTO = {
  id: string;
  taskId: string;
  machineId: string;
  usageHours: number | null;
  hectares: number | null;
  workDate: string | null;
  observations: string | null;
  createdAt: string;
};

export function listMachineUsages(): Promise<MachineUsageDTO[]> {
  return apiGet<MachineUsageDTO[]>("/machine-usages");
}

export type MachineAlertDTO = MachineDTO & {
  /** Lifetime totals. */
  usageHours: number;
  hectares: number;
  /** Usage since the last maintenance, the one compared with the limits. */
  hoursSinceService: number;
  hectaresSinceService: number;
  lastServiceAt: string | null;
  hoursLimit: number | null;
  hectaresLimit: number | null;
  due: boolean;
  reasons: ("HOURS" | "HECTARES")[];
};

export function listMachineAlerts(): Promise<MachineAlertDTO[]> {
  return apiGet<MachineAlertDTO[]>("/machines/alerts");
}

export type MaintenanceThresholdDTO = {
  companyId: string;
  machineType: string;
  hoursLimit: number | null;
  hectaresLimit: number | null;
};

export function listMaintenanceThresholds(): Promise<MaintenanceThresholdDTO[]> {
  return apiGet<MaintenanceThresholdDTO[]>("/maintenance-thresholds");
}

export function saveMaintenanceThreshold(machineType: string, body: { hoursLimit?: number; hectaresLimit?: number }): Promise<MaintenanceThresholdDTO> {
  return apiPut(`/maintenance-thresholds/${encodeURIComponent(machineType)}`, body);
}

export function deleteMaintenanceThreshold(machineType: string): Promise<void> {
  return apiDelete(`/maintenance-thresholds/${encodeURIComponent(machineType)}`);
}

export type CompanyMachineMetrics = {
  fuelPurchasedLiters: number;
  fuelConsumedLiters: number;
  fuelBalanceLiters: number;
  usageHours: number;
  hectares: number;
  maintenanceCost: number;
  repairCost: number;
};
export type ConsolidatedMachineReportDTO = {
  rows: (CompanyMachineMetrics & { companyId: string; companyName: string })[];
  totals: CompanyMachineMetrics;
};

export function getConsolidatedMachineReport(): Promise<ConsolidatedMachineReportDTO> {
  return apiGet<ConsolidatedMachineReportDTO>("/machine-reports/consolidated");
}

export function createMachineActivity(
  body: CreateMachineActivityBody,
): Promise<MachineActivityDTO> {
  return apiPost<MachineActivityDTO>("/machine-activities", body);
}

export function attachFuelReceipt(activityId: string, dataUrl: string): Promise<{ attached: true }> {
  return apiPost(`/machine-activities/${encodeURIComponent(activityId)}/receipt`, { dataUrl });
}

/** Downloads protected bytes with the same bearer token as the JSON API. */
export async function downloadFuelReceipt(activityId: string): Promise<Blob> {
  const path = `/machine-activities/${encodeURIComponent(activityId)}/receipt`;
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: "no-store",
  });
  if (res.status === 401) handleUnauthorized();
  if (!res.ok) throw new ApiError(res.status, `GET ${path} -> ${res.status}`, await parseBody(res));
  return res.blob();
}

/** History and private attachments of financial instruments. */
export type InstrumentStatusChange = {
  id: string; fromStatus: string; toStatus: string; changedBy: string;
  changedAt: string; reason: string | null;
};

export function listChequeHistory(id: string): Promise<InstrumentStatusChange[]> {
  return apiGet(`/cheques/${encodeURIComponent(id)}/history`);
}
export function listEcheqHistory(id: string): Promise<InstrumentStatusChange[]> {
  return apiGet(`/echeqs/${encodeURIComponent(id)}/history`);
}
export function uploadChequePhoto(id: string, slot: "front" | "back", dataUrl: string): Promise<{ attached: true }> {
  return apiPost(`/cheques/${encodeURIComponent(id)}/photos/${slot}`, { dataUrl });
}
export function uploadEcheqPhoto(id: string, dataUrl: string): Promise<{ attached: true }> {
  return apiPost(`/echeqs/${encodeURIComponent(id)}/photo`, { dataUrl });
}
/** Downloads protected bytes from a server path with the API bearer token. */
async function downloadProtectedBlob(path: string): Promise<Blob> {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: "no-store",
  });
  if (res.status === 401) handleUnauthorized();
  if (!res.ok) throw new ApiError(res.status, `GET ${path} -> ${res.status}`, await parseBody(res));
  return res.blob();
}
export function downloadChequePhoto(id: string, slot: "front" | "back"): Promise<Blob> {
  return downloadProtectedBlob(`/cheques/${encodeURIComponent(id)}/photos/${slot}`);
}
export function downloadEcheqPhoto(id: string): Promise<Blob> {
  return downloadProtectedBlob(`/echeqs/${encodeURIComponent(id)}/photo`);
}
/**
 * Downloads a reception photo from the authenticated route its `url` points to
 * (`/receptions/:id/photos/:photoId/file`). The photo is never public, so it
 * must be fetched with the bearer token and shown through an object URL.
 */
export function downloadReceptionPhoto(url: string): Promise<Blob> {
  return downloadProtectedBlob(url);
}
/**
 * Downloads a daily report photo from the authenticated route its `url` points
 * to (`/daily-reports/:id/photos/:photoId/file`), with the bearer token (R008).
 */
export function downloadDailyReportPhoto(url: string): Promise<Blob> {
  return downloadProtectedBlob(url);
}

/* ------------------------------------------------------------------ */
/* Livestock events and weight records                                 */
/* ------------------------------------------------------------------ */

export type LivestockEventType =
  | "VACUNACION"
  | "TRATAMIENTO"
  | "CASTRACION"
  | "INSEMINACION"
  | "PARTO"
  | "ENFERMEDAD";

export type CreateLivestockEventBody = {
  livestockId: string;
  eventType: LivestockEventType;
  eventDate: string;
  operatorId: string;
  obs?: string;
  vaccine?: string | null;
  dose?: number | null;
};

export function createLivestockEvent(
  body: CreateLivestockEventBody,
): Promise<LivestockEventDTO> {
  return apiPost<LivestockEventDTO>("/livestock-events", body);
}

export type CreateWeightRecordBody = {
  livestockId: string;
  operatorId: string;
  weight: number;
  measuredAt: string;
};

export function createWeightRecord(
  body: CreateWeightRecordBody,
): Promise<WeightRecordDTO> {
  return apiPost<WeightRecordDTO>("/weight-records", body);
}

/* ------------------------------------------------------------------ */
/* Users (personal)                                                    */
/* ------------------------------------------------------------------ */

export type UserRole =
  | "ADMIN"
  | "OPERARIO"
  | "SUPERVISOR"
  | "PRODUCTOR"
  | "CONTRATISTA"
  | "VETERINARIO"
  | "INGENIERO";

export type UserDTO = {
  id: string;
  email: string;
  username: string | null;
  role: UserRole;
  active: boolean;
};

export type CreateUserBody = {
  email: string;
  username?: string;
  password: string;
  role: UserRole;
  companyId: string;
  active?: boolean;
};

export function listUsers(): Promise<UserDTO[]> {
  return apiGet<UserDTO[]>("/users");
}

export function createUser(body: CreateUserBody): Promise<UserDTO> {
  return apiPost<UserDTO>("/users", body);
}

/* ------------------------------------------------------------------ */
/* Machines and daily reports (creation)                               */
/* ------------------------------------------------------------------ */

export type CreateMachineBody = {
  name: string;
  brand: string;
  entryDate: string;
  type?: string | null;
  companyId?: string;
};

export function updateMachine(id: string, body: { type?: string | null; status?: MachineStatus }): Promise<MachineDTO> {
  return apiPut<MachineDTO>(`/machines/${encodeURIComponent(id)}`, body);
}

export function createMachine(body: CreateMachineBody): Promise<MachineDTO> {
  return apiPost<MachineDTO>("/machines", body);
}

export type CreateDailyReportBody = {
  taskId: string;
  date: string;
  hectares: number;
  hours: number;
  crop?: string | null;
  campaign?: string | null;
  harvestedKg?: number | null;
  items: { inputId: string; quantity: number; unit?: string }[];
  id?: string;
};

export function createDailyReport(body: CreateDailyReportBody): Promise<DailyReportDTO> {
  return apiPost<DailyReportDTO>("/daily-reports", body);
}

/* ------------------------------------------------------------------ */
/* External integrations (Sprint 3): weather, USD and grain prices     */
/* ------------------------------------------------------------------ */

/**
 * Mirrors `WeatherOutput` (design §2.8). Every degradable source carries
 * `stale` plus the `fetchedAt` ISO timestamp of the value actually served, so
 * a cached reading is never presented as fresh (spec A8).
 */
export type WeatherLocation = {
  lat: number;
  lon: number;
  resolvedFrom: "coordinates" | "lot" | "farm";
  lotId: string | null;
  usedFarmFallback: boolean;
};

export type WeatherCurrent = {
  temperatureC: number;
  windSpeedKnots: number;
  windDirectionDeg: number;
  precipitationMm: number;
};

export type WeatherHourlyPoint = {
  time: string;
  windSpeedKnots: number;
  windDirectionDeg: number;
  precipitationMm: number;
};

export type WeatherDailyPoint = {
  date: string;
  precipitationSumMm: number;
  precipitationProbabilityMax: number | null;
};

export type RadarFrame = {
  time: string;
  path: string;
};

export type RadarResponse = {
  host: string;
  frames: RadarFrame[];
  /** `${host}${path}/256/{z}/{x}/{y}/2/1_1.png` — the client fetches tiles from the CDN. */
  tileTemplate: string;
  coverageWarning: boolean;
};

export type WeatherResponse = {
  source: "open-meteo" | "open-meteo+rainviewer";
  location: WeatherLocation;
  current: WeatherCurrent;
  hourly: WeatherHourlyPoint[];
  daily: WeatherDailyPoint[];
  radar: RadarResponse | null;
  stale: boolean;
  /** ISO 8601 */
  fetchedAt: string;
};

export type UsdRateResponse = {
  source: "dolarapi.com";
  casa: "oficial";
  moneda: "USD";
  nombre: string;
  compra: number;
  venta: number;
  /** ISO 8601 published by the source. */
  fechaActualizacion: string;
  stale: boolean;
  /** ISO 8601 */
  fetchedAt: string;
};

export type GrainKey = "trigo" | "maiz" | "girasol" | "soja" | "sorgo";

export type GrainPriceRow = {
  grain: GrainKey;
  label: string;
  pricePerTonArs: number | null;
  pricePerTonUsd: number | null;
};

export type GrainPricesResponse = {
  source: "cac.bcr.com.ar";
  /** ISO 8601 (`YYYY-MM-DD`) — the published board date. */
  date: string;
  publishedAt: string | null;
  bnaRate: number | null;
  prices: GrainPriceRow[];
  stale: boolean;
  /** ISO 8601 */
  fetchedAt: string;
};

/** Current weather and 7-day forecast for explicit coordinates. */
export function getWeather(lat: number, lon: number): Promise<WeatherResponse> {
  return apiGet<WeatherResponse>(`/weather/current?lat=${lat}&lon=${lon}`);
}

/** Weather resolved server-side from the lot's polygon (tenant-scoped). */
export function getLotWeather(lotId: string): Promise<WeatherResponse> {
  return apiGet<WeatherResponse>(`/lots/${encodeURIComponent(lotId)}/weather`);
}

/** Official USD rate (Banco Nación) as exposed by the backend. */
export function getUsdOfficial(): Promise<UsdRateResponse> {
  return apiGet<UsdRateResponse>("/exchange-rate/usd");
}

/** BCR grain board: Trigo, Maíz, Girasol, Soja and Sorgo in $/Tn and US$/Tn. */
export function getGrainPrices(): Promise<GrainPricesResponse> {
  return apiGet<GrainPricesResponse>("/grain-prices");
}

/* ------------------------------------------------------------------ */
/* Client portal dashboard (GET /clients/me/dashboard)                 */
/* ------------------------------------------------------------------ */

export type ClientDashboardFarmDTO = {
  id: string;
  name: string;
  location: string | null;
  surface: number;
  lotsCount: number;
  totalAreaHa: number;
};

export type ClientDashboardLotRecipeDTO = {
  id: string;
  date: string;
  crop: string | null;
  pest: string | null;
  sprayVolume: number;
  sprayVolumeUnit: string;
  reapplicationDate: string | null;
  items: Array<{
    id: string;
    inputName: string;
    dose: number;
    dosageBasis: DosageBasis;
    unit: string | null;
  }>;
};

export type ClientDashboardLotDTO = {
  id: string;
  farmId: string;
  farmName: string;
  name: string;
  coords: string | null;
  polygon: GeoJsonPolygon | null;
  area: number;
  active: boolean;
  state: LotState;
  crop: string | null;
  campaign: string | null;
  sownHectares: number;
  harvestedHectares: number;
  harvestedKg: number;
  yieldKgPerHa: number | null;
  reportsCount: number;
  lastActivityDate: string | null;
  lastLaborName: string | null;
  activeRecipe: ClientDashboardLotRecipeDTO | null;
};

export type ClientDashboardCropBreakdownDTO = {
  crop: string;
  lotsCount: number;
  totalAreaHa: number;
  sownHectares: number;
  harvestedHectares: number;
  harvestedKg: number;
  avgYieldKgPerHa: number | null;
};

export type ClientDashboardLaborProgressDTO = {
  kind: "SIEMBRA" | "PULVERIZACION" | "FERTILIZACION" | "COSECHA";
  label: string;
  workedHectares: number;
  coveredHectares: number;
  coveragePct: number;
  reportsCount: number;
};

export type ClientDashboardWeeklyPointDTO = {
  weekStart: string;
  label: string;
  hectares: number;
  harvestedKg: number;
  reportsCount: number;
};

export type ClientDashboardTodayTaskDTO = {
  id: string;
  lotId: string;
  lotName: string;
  farmName: string;
  laborTypeName: string;
  laborKind: LaborKind;
  status: "PENDIENTE" | "EN_PROGRESO" | "FINALIZADA";
  prescriptionStatus: "NO_REQUIERE" | "SIN_RECETA" | "CON_RECETA";
  startedAt: string | null;
  finishedAt: string | null;
};

export type ClientDashboardActivityItemDTO = {
  id: string;
  lotId: string;
  lotName: string;
  farmId: string;
  farmName: string;
  companyName: string;
  laborTypeName: string;
  laborKind: LaborKind;
  date: string;
  hectares: number;
  hours: number;
  crop: string | null;
  campaign: string | null;
  harvestedKg: number | null;
  yieldKgPerHa: number | null;
  items: Array<{
    id: string;
    inputId: string;
    inputName: string;
    quantity: number;
    unit: string;
  }>;
  photos: Array<{
    id: string;
    url: string;
    orderIndex: number;
  }>;
};

export type ClientDashboardDTO = {
  client: { id: string; name: string };
  appliedFilters: {
    farmId: string | null;
    campaign: string | null;
    from: string | null;
    to: string | null;
  };
  farms: ClientDashboardFarmDTO[];
  campaigns: string[];
  summary: {
    totalFarms: number;
    totalLots: number;
    activeLots: number;
    totalSurfaceHa: number;
    sownHectares: number;
    appliedHectares: number;
    harvestedHectares: number;
    totalHarvestedKg: number;
    avgYieldKgPerHa: number | null;
    approvedReportsCount: number;
    todayTasksCount: number;
    inProgressTasksCount: number;
    lowOrMissingInputsCount: number;
    pendingReceptionsCount: number;
  };
  lotStateCounts: Record<LotState, number>;
  lots: ClientDashboardLotDTO[];
  cropBreakdown: ClientDashboardCropBreakdownDTO[];
  laborProgress: ClientDashboardLaborProgressDTO[];
  weeklyActivity: ClientDashboardWeeklyPointDTO[];
  todayTasks: ClientDashboardTodayTaskDTO[];
  recentActivities: ClientDashboardActivityItemDTO[];
  stockBalance: StockBalanceSummaryItemDTO[];
  receptions: {
    pendingCount: number;
    validatedCount: number;
    recent: Array<{
      id: string;
      date: string;
      status: ReceptionStatus;
      itemsCount: number;
    }>;
  };
};

export function getClientDashboard(params?: {
  farmId?: string;
  campaign?: string;
  from?: string;
  to?: string;
}): Promise<ClientDashboardDTO> {
  const qs = new URLSearchParams();
  if (params?.farmId) qs.set("farmId", params.farmId);
  if (params?.campaign) qs.set("campaign", params.campaign);
  if (params?.from) qs.set("from", params.from);
  if (params?.to) qs.set("to", params.to);
  const query = qs.toString();
  return apiGet<ClientDashboardDTO>(
    `/clients/me/dashboard${query ? `?${query}` : ""}`,
  );
}

export type ClientReportSummaryDTO = {
  source: "ai" | "fallback";
  model: string | null;
  summaryParagraph: string;
  keyHighlights: string[];
  attentionItems: string[];
};

export function getClientReportSummary(params?: {
  farmId?: string;
  campaign?: string;
  from?: string;
  to?: string;
  periodLabel?: string;
  metrics?: string[];
}): Promise<ClientReportSummaryDTO> {
  const qs = new URLSearchParams();
  if (params?.farmId) qs.set("farmId", params.farmId);
  if (params?.campaign) qs.set("campaign", params.campaign);
  if (params?.from) qs.set("from", params.from);
  if (params?.to) qs.set("to", params.to);
  if (params?.periodLabel) qs.set("periodLabel", params.periodLabel);
  if (params?.metrics && params.metrics.length > 0) {
    qs.set("metrics", params.metrics.join(","));
  }
  const query = qs.toString();
  return apiGet<ClientReportSummaryDTO>(
    `/clients/me/dashboard/report-summary${query ? `?${query}` : ""}`,
  );
}

/* ------------------------------------------------------------------ */
/* Finanzas: tarifario                                                 */
/* ------------------------------------------------------------------ */

export type MoneyUnit = "ARS" | "USD" | "KG_CEREAL";
export type Grain = "TRIGO" | "MAIZ" | "GIRASOL" | "SOJA" | "SORGO";
export type TariffBasis = "POR_HECTAREA" | "POR_HORA";

/** One side of a tariff. Amounts travel as decimal strings, never numbers. */
export type TariffComponentDTO = {
  amount: string;
  unit: MoneyUnit;
  /** Set if and only if `unit` is `KG_CEREAL`. */
  grain: Grain | null;
  basis: TariffBasis;
};

export type TariffDTO = {
  id: string;
  laborTypeId: string;
  price: TariffComponentDTO;
  cost: TariffComponentDTO;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
};

/** Body of `PUT /tariffs/:laborTypeId`. The company comes from the token. */
export type TariffInput = {
  price: Omit<TariffComponentDTO, "grain"> & { grain?: Grain | null };
  cost: Omit<TariffComponentDTO, "grain"> & { grain?: Grain | null };
};

export type TariffKgEquivalentDTO = {
  tariffId: string;
  laborTypeId: string;
  /** Kilos of the chosen grain; `null` when there is no market price. */
  priceKg: string | null;
  costKg: string | null;
};

export type TariffKgEquivalentsDTO = {
  grain: Grain;
  /** ARS per ton of the chosen grain; `null` when the board has no price. */
  grainArsPerTon: string | null;
  calculatedAt: string;
  items: TariffKgEquivalentDTO[];
};

/** Tariffs of the session company (ADMIN only). */
export function getTariffs(): Promise<TariffDTO[]> {
  return apiGet<TariffDTO[]>("/tariffs");
}

/** Creates or replaces the tariff of a labor type (one tariff per labor type). */
export function putTariff(laborTypeId: string, input: TariffInput): Promise<TariffDTO> {
  return apiPut<TariffDTO>(`/tariffs/${encodeURIComponent(laborTypeId)}`, input);
}

export function deleteTariff(laborTypeId: string): Promise<void> {
  return apiDelete<void>(`/tariffs/${encodeURIComponent(laborTypeId)}`);
}

/** Equivalent in kilos of one grain; the grain choice is UI-only (never persisted). */
export function getTariffKgEquivalents(grain: Grain): Promise<TariffKgEquivalentsDTO> {
  return apiGet<TariffKgEquivalentsDTO>(`/tariffs/kg-equivalents?grain=${encodeURIComponent(grain)}`);
}

/* ------------------------------------------------------------------ */
/* Finanzas: gastos, categorías y sugerencias                          */
/* ------------------------------------------------------------------ */

export type UsdRateType = "OFICIAL_VENTA" | "OFICIAL_COMPRA" | "BNA_PIZARRA";

/** Expense category, shared by every company of the tenant. */
export type ExpenseCategoryDTO = {
  id: string;
  tenantId: string;
  name: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

/** Manual expense. Amounts travel as decimal strings, never numbers. */
export type ExpenseDTO = {
  id: string;
  companyId: string;
  lotId: string;
  categoryId: string;
  /** Day of the expense (UTC midnight). */
  date: string;
  description: string;
  amount: string;
  unit: MoneyUnit;
  grain: Grain | null;
  grainArsPerTon: string | null;
  usdRate: string | null;
  usdRateType: UsdRateType | null;
  priceSource: string | null;
  priceFetchedAt: string | null;
  /** Valued with an out-of-date cached price (the provider was down). */
  priceStale: boolean;
  amountArs: string;
  valuedAt: string;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
  /** Id of the PENDIENTE suggestion of this expense, if any. */
  pendingSuggestionId: string | null;
};

/** Body of `POST /expenses`. The company comes from the token. */
export type ExpenseInput = {
  lotId: string;
  categoryId: string;
  /** `YYYY-MM-DD`. */
  date: string;
  description: string;
  amount: string;
  unit: MoneyUnit;
  /** Only with `KG_CEREAL`. */
  grain?: Grain | null;
};

/** Partial edit (`PATCH /expenses/:id`) or proposed values of an edit suggestion. */
export type ExpenseChangesInput = Partial<ExpenseInput>;

/** Money fields sent to `POST /expenses/preview`. */
export type ExpensePreviewInput = Pick<ExpenseInput, "amount" | "unit" | "grain">;

/** Valuation of an expense in ARS for the confirmation summary; nothing is stored. */
export type ExpensePreviewDTO = {
  amount: string;
  unit: MoneyUnit;
  grain: Grain | null;
  amountArs: string;
  grainArsPerTon: string | null;
  usdRate: string | null;
  usdRateType: UsdRateType | null;
  priceSource: string | null;
  priceFetchedAt: string | null;
  priceStale: boolean;
  valuedAt: string;
};

export type ExpenseSuggestionKind = "EDICION" | "BAJA";
export type ExpenseSuggestionStatus = "PENDIENTE" | "APROBADA" | "RECHAZADA";

export type ExpenseSuggestionDTO = {
  id: string;
  expenseId: string;
  companyId: string;
  kind: ExpenseSuggestionKind;
  status: ExpenseSuggestionStatus;
  /** Only the fields an EDICION proposes are set. */
  proposed: {
    lotId: string | null;
    categoryId: string | null;
    date: string | null;
    description: string | null;
    amount: string | null;
    unit: MoneyUnit | null;
    grain: Grain | null;
  };
  suggestedBy: string;
  rejectionReason: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  /** Summary of the expense; still present when it was removed by an approved BAJA. */
  expense: {
    id: string;
    lotId: string;
    categoryId: string;
    date: string;
    description: string;
    amount: string;
    unit: MoneyUnit;
    grain: Grain | null;
    amountArs: string;
    deleted: boolean;
  };
};

export type ExpenseFilters = {
  lotId?: string;
  categoryId?: string;
  from?: string;
  to?: string;
};

export function getExpenseCategories(): Promise<ExpenseCategoryDTO[]> {
  return apiGet<ExpenseCategoryDTO[]>("/expense-categories");
}

export function createExpenseCategory(name: string): Promise<ExpenseCategoryDTO> {
  return apiPost<ExpenseCategoryDTO>("/expense-categories", { name });
}

/** Renames a category or toggles `active`. */
export function updateExpenseCategory(
  id: string,
  body: { name?: string; active?: boolean },
): Promise<ExpenseCategoryDTO> {
  return apiPatch<ExpenseCategoryDTO>(`/expense-categories/${encodeURIComponent(id)}`, body);
}

/** Answers 409 when the category is in use: deactivate it instead. */
export function deleteExpenseCategory(id: string): Promise<{ message: string }> {
  return apiDelete<{ message: string }>(`/expense-categories/${encodeURIComponent(id)}`);
}

export function getExpenses(filters: ExpenseFilters = {}): Promise<ExpenseDTO[]> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return apiGet<ExpenseDTO[]>(`/expenses${query ? `?${query}` : ""}`);
}

/** Values the expense in ARS for the confirmation summary (D24); stores nothing. */
export function previewExpense(input: ExpensePreviewInput): Promise<ExpensePreviewDTO> {
  return apiPost<ExpensePreviewDTO>("/expenses/preview", input);
}

export function createExpense(input: ExpenseInput): Promise<ExpenseDTO> {
  return apiPost<ExpenseDTO>("/expenses", input);
}

/** Direct edit (ADMIN only). */
export function updateExpense(id: string, changes: ExpenseChangesInput): Promise<ExpenseDTO> {
  return apiPatch<ExpenseDTO>(`/expenses/${encodeURIComponent(id)}`, changes);
}

/** Direct removal (ADMIN only): the expense is logically deleted. */
export function deleteExpense(id: string): Promise<{ message: string }> {
  return apiDelete<{ message: string }>(`/expenses/${encodeURIComponent(id)}`);
}

/** The SUPERVISOR proposes an edit or a removal; the ADMIN decides. */
export function createExpenseSuggestion(
  expenseId: string,
  body: { kind: "EDICION"; changes: ExpenseChangesInput } | { kind: "BAJA" },
): Promise<ExpenseSuggestionDTO> {
  const payload = body.kind === "EDICION" ? { kind: body.kind, ...body.changes } : { kind: body.kind };
  return apiPost<ExpenseSuggestionDTO>(`/expenses/${encodeURIComponent(expenseId)}/suggestions`, payload);
}

/** ADMIN: every suggestion of the company. SUPERVISOR: only their own. */
export function getExpenseSuggestions(status?: ExpenseSuggestionStatus): Promise<ExpenseSuggestionDTO[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return apiGet<ExpenseSuggestionDTO[]>(`/expense-suggestions${query}`);
}

export function approveExpenseSuggestion(id: string): Promise<ExpenseSuggestionDTO> {
  return apiPost<ExpenseSuggestionDTO>(`/expense-suggestions/${encodeURIComponent(id)}/approve`);
}

export function rejectExpenseSuggestion(id: string, reason: string): Promise<ExpenseSuggestionDTO> {
  return apiPost<ExpenseSuggestionDTO>(`/expense-suggestions/${encodeURIComponent(id)}/reject`, { reason });
}

/* ------------------------------------------------------------------ */
/* Finanzas: calculadora de rentabilidad por lote (ADMIN)              */
/* ------------------------------------------------------------------ */

export type ValuationMode = "AL_APROBAR" | "A_VALOR_HOY";

/** The range the API resolved; `campaign` is null for a custom range. */
export type ProfitabilityRangeDTO = {
  campaign: string | null;
  from: string;
  to: string;
};

/** The filter of the calculator: a campaign, or a from/to range, never both. */
export type ProfitabilityFilter = { campaign: string } | { from: string; to: string };

/** Amounts are decimal strings (ARS with 2 decimals); ratios have 4 decimals. */
export type LotMetricsDTO = {
  areaHa: string;
  incomeArs: string;
  standardCostArs: string;
  expensesArs: string;
  costArs: string;
  marginArs: string;
  marginPerHaArs: string | null;
  /** `null` when the cost is 0: shown as "—". */
  profitability: string | null;
};

export type LotProfitabilityRowDTO = LotMetricsDTO & {
  lotId: string;
  lotName: string;
  farmName: string;
  clientName: string;
};

export type ProfitabilityTotalsDTO = {
  areaHa: string;
  incomeArs: string;
  costArs: string;
  marginArs: string;
  marginPerHaArs: string | null;
  profitability: string | null;
};

export type PendingValuationDTO = {
  reports: number;
  hectares: string;
};

export type ProfitabilityValuationDTO = {
  usdRateType: UsdRateType | null;
  priceDate: string | null;
};

/** What the calculator selectors offer: lots with activity in the range, before the scope. */
export type LotScopeOptionsDTO = {
  clients: Array<{ id: string; name: string }>;
  farms: Array<{ id: string; name: string; clientId: string }>;
  lots: Array<{ id: string; name: string; farmId: string }>;
};

/** Optional scope of the list: an empty or missing id is not sent. */
export type ProfitabilityScope = { clientId?: string; farmId?: string; lotId?: string };

export type LotProfitabilityListDTO = {
  mode: ValuationMode;
  range: ProfitabilityRangeDTO;
  lots: LotProfitabilityRowDTO[];
  totals: ProfitabilityTotalsDTO;
  pending: PendingValuationDTO;
  valuation: ProfitabilityValuationDTO;
  options: LotScopeOptionsDTO;
};

export type ProfitabilityReportDTO = {
  reportId: string;
  date: string;
  laborName: string;
  quantity: string;
  hectares: string;
  hours: string;
  price: TariffComponentDTO;
  cost: TariffComponentDTO;
  incomeNative: string;
  incomeArs: string;
  standardCostNative: string;
  standardCostArs: string;
  /** About the valuation at approval time, whatever the mode. */
  priceStale: boolean;
  priceFetchedAt: string | null;
  valuedAt: string;
  lateValuation: boolean;
};

export type ProfitabilityExpenseDTO = {
  expenseId: string;
  date: string;
  description: string;
  amount: string;
  unit: MoneyUnit;
  grain: Grain | null;
  amountArs: string;
  /** About the valuation at load time, whatever the mode. */
  priceStale: boolean;
  priceFetchedAt: string | null;
  valuedAt: string;
};

export type ProfitabilityExpenseGroupDTO = {
  categoryId: string;
  categoryName: string;
  subtotalArs: string;
  expenses: ProfitabilityExpenseDTO[];
};

export type LotProfitabilityDetailDTO = {
  mode: ValuationMode;
  range: ProfitabilityRangeDTO;
  lot: { lotId: string; lotName: string; farmName: string; clientName: string; areaHa: string };
  summary: LotMetricsDTO;
  reports: ProfitabilityReportDTO[];
  expensesByCategory: ProfitabilityExpenseGroupDTO[];
  pending: PendingValuationDTO;
  valuation: ProfitabilityValuationDTO;
};

function profitabilityQuery(filter: ProfitabilityFilter, mode: ValuationMode): string {
  const params = new URLSearchParams();
  if ("campaign" in filter) {
    params.set("campaign", filter.campaign);
  } else {
    params.set("from", filter.from);
    params.set("to", filter.to);
  }
  params.set("mode", mode);
  return params.toString();
}

/** Profitability by lot of the session company (ADMIN only; the firm comes from the token). */
export function getLotProfitability(
  filter: ProfitabilityFilter,
  mode: ValuationMode,
  scope: ProfitabilityScope = {},
): Promise<LotProfitabilityListDTO> {
  // The scope is for the list only: the detail request is built without it.
  const params = new URLSearchParams(profitabilityQuery(filter, mode));
  if (scope.clientId) params.set("clientId", scope.clientId);
  if (scope.farmId) params.set("farmId", scope.farmId);
  if (scope.lotId) params.set("lotId", scope.lotId);
  return apiGet<LotProfitabilityListDTO>(`/profitability/lots?${params.toString()}`);
}

/** Detail of one lot for the same range and mode as the list. */
export function getLotProfitabilityDetail(
  lotId: string,
  filter: ProfitabilityFilter,
  mode: ValuationMode,
): Promise<LotProfitabilityDetailDTO> {
  return apiGet<LotProfitabilityDetailDTO>(
    `/profitability/lots/${encodeURIComponent(lotId)}?${profitabilityQuery(filter, mode)}`,
  );
}
