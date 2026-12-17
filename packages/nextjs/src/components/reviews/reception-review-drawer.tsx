"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Drawer, StatusBadge, type StatusMap } from "@/components/ui/primitives";
import { Alert, useToast } from "@/components/ui/feedback";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TextField, TextareaField } from "@/components/ui/form";
import { CheckIcon, XIcon } from "@/components/ui/icons";
import {
  ApiError,
  downloadReceptionPhoto,
  listReceptionPhotos,
  rejectReception,
  validateReception,
  RECEPTION_STATUS_LABELS,
  type ReceptionDTO,
  type ReceptionItemDTO,
  type ReceptionPhotoDTO,
  type ReceptionStatus,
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

export const RECEPTION_BADGE: StatusMap<ReceptionStatus> = {
  PENDIENTE_VALIDACION: { label: RECEPTION_STATUS_LABELS.PENDIENTE_VALIDACION, tone: "wheat" },
  VALIDADA: { label: RECEPTION_STATUS_LABELS.VALIDADA, tone: "green" },
  RECHAZADA: { label: RECEPTION_STATUS_LABELS.RECHAZADA, tone: "earth" },
};

function varianceTone(variance: number): string {
  return variance < 0 ? "text-danger" : variance > 0 ? "text-success" : "text-ink-soft";
}

function describeReceptionError(err: unknown): string {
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
    if (err.status === 403) {
      return "Tu rol no tiene permiso para resolver esta recepción.";
    }
    return `No se pudo completar la acción (código ${err.status}).`;
  }
  return "Ocurrió un error inesperado. Intentá nuevamente.";
}

/* ------------------------------------------------------------------ */
/* Photo gallery                                                       */
/* ------------------------------------------------------------------ */

/** Read-only photo strip used in the delivery detail / validation drawer. */
export function ReceptionPhotoGallery({
  photos,
  loading = false,
  subject = "del ingreso",
  download = downloadReceptionPhoto,
}: {
  photos: Pick<ReceptionPhotoDTO, "id" | "url" | "orderIndex">[];
  loading?: boolean;
  /** How the alt text names the record: "Foto 1 del ingreso". */
  subject?: string;
  /** Fetches a server photo with the bearer token. */
  download?: (url: string) => Promise<Blob>;
}) {
  if (loading && photos.length === 0) {
    return <div className="skeleton h-32 w-44 rounded-lg" aria-hidden="true" />;
  }

  const ordered = [...photos].sort((a, b) => a.orderIndex - b.orderIndex);

  if (ordered.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-agro-border px-3 py-4 text-center text-sm text-ink-soft">
        Sin fotos adjuntas.
      </p>
    );
  }

  return (
    <div className="flex flex-wrap gap-3">
      {ordered.map((photo, index) => (
        <ReceptionPhotoTile
          key={photo.id}
          photo={photo}
          index={index}
          subject={subject}
          download={download}
        />
      ))}
    </div>
  );
}

type PhotoSource =
  | { status: "loading" }
  | { status: "ready"; src: string }
  | { status: "error" };

/**
 * A local `data:`/`blob:` preview is shown as is. A server photo sits behind an
 * authenticated route, so it is fetched with the bearer token and shown through
 * an object URL, revoked when the tile unmounts (the gallery closes or the photo
 * leaves the list) or its URL changes.
 */
function useReceptionPhotoSource(
  url: string,
  download: (url: string) => Promise<Blob>,
): PhotoSource {
  const isLocal = url.startsWith("data:") || url.startsWith("blob:");
  const [remote, setRemote] = useState<{ url: string; source: PhotoSource } | null>(null);

  useEffect(() => {
    if (isLocal) return;
    let alive = true;
    let objectUrl: string | null = null;
    download(url)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (alive) {
          setRemote({ url, source: { status: "ready", src: objectUrl } });
        } else {
          URL.revokeObjectURL(objectUrl);
        }
      })
      .catch(() => {
        if (alive) setRemote({ url, source: { status: "error" } });
      });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, isLocal, download]);

  if (isLocal) return { status: "ready", src: url };
  return remote?.url === url ? remote.source : { status: "loading" };
}

function ReceptionPhotoTile({
  photo,
  index,
  subject,
  download,
}: {
  photo: Pick<ReceptionPhotoDTO, "id" | "url" | "orderIndex">;
  index: number;
  subject: string;
  download: (url: string) => Promise<Blob>;
}) {
  const source = useReceptionPhotoSource(photo.url, download);
  const [broken, setBroken] = useState(false);
  const tileClass = "h-32 w-44 rounded-lg border border-agro-border";

  if (source.status === "loading") {
    return <div className={`skeleton ${tileClass}`} aria-hidden="true" />;
  }

  if (source.status === "error" || broken) {
    return (
      <div
        className={`${tileClass} flex items-center justify-center border-dashed px-3 text-center text-xs text-ink-soft`}
        role="img"
        aria-label={`Foto ${index + 1} ${subject} no disponible`}
      >
        No se pudo cargar la foto.
      </div>
    );
  }

  const img = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={source.src}
      alt={`Foto ${index + 1} ${subject}`}
      onError={() => setBroken(true)}
      className={`${tileClass} object-cover transition-opacity hover:opacity-90`}
    />
  );

  if (photo.url.startsWith("data:")) {
    return <div>{img}</div>;
  }

  return (
    <a href={source.src} target="_blank" rel="noopener noreferrer" title="Abrir foto en tamaño completo">
      {img}
    </a>
  );
}

/* ------------------------------------------------------------------ */
/* Drawer wrapper                                                      */
/* ------------------------------------------------------------------ */

export type ReceptionReviewDrawerProps = {
  reception: ReceptionDTO | null;
  canResolve: boolean;
  isClientView?: boolean;
  onClose: () => void;
  onResolved?: (action: "validate" | "reject") => void | Promise<void>;
};

function ReceptionReviewDrawerInner({
  reception,
  canResolve,
  isClientView = false,
  onClose,
  onResolved,
}: {
  reception: ReceptionDTO;
  canResolve: boolean;
  isClientView?: boolean;
  onClose: () => void;
  onResolved?: (action: "validate" | "reject") => void | Promise<void>;
}) {
  const toast = useToast();

  const [validatedById, setValidatedById] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    reception.items.forEach((item) => {
      initial[item.inputId] = String(item.quantity);
    });
    return initial;
  });
  const [photos, setPhotos] = useState<ReceptionPhotoDTO[]>(() => reception.photos ?? []);
  const [photosLoading, setPhotosLoading] = useState(() => !reception.photos);
  const [validateError, setValidateError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [rejectConfirmOpen, setRejectConfirmOpen] = useState(false);
  const [rejecting, setRejecting] = useState(false);

  // Photos may not be embedded in the list payload yet; fetch them as a
  // best-effort enrichment without blocking the detail view.
  useEffect(() => {
    if (reception.photos) return;
    let alive = true;

    listReceptionPhotos(reception.id)
      .then((fetched) => {
        if (alive) setPhotos(fetched);
      })
      .catch(() => {
        /* Photos are additive: a failure must not block the drawer. */
      })
      .finally(() => {
        if (alive) setPhotosLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [reception.id, reception.photos]);

  const handleValidate = useCallback(async () => {
    if (validating || rejecting) return;
    const parsed = reception.items.map((item) => ({
      inputId: item.inputId,
      quantity: Number(validatedById[item.inputId] ?? ""),
    }));
    const invalid = parsed.some((p) => !Number.isFinite(p.quantity) || p.quantity <= 0);
    if (invalid) {
      setValidateError("Cada cantidad validada debe ser mayor a cero.");
      return;
    }
    setValidating(true);
    setValidateError(null);
    try {
      await validateReception(
        reception.id,
        parsed.map((p) => ({ inputId: p.inputId, validatedQuantity: p.quantity })),
      );
      toast.success("Recepción validada", "El stock del cliente se actualizó.");
      onClose();
      await onResolved?.("validate");
    } catch (err) {
      const message = describeReceptionError(err);
      setValidateError(message);
      toast.error(message);
    } finally {
      setValidating(false);
    }
  }, [reception, validating, rejecting, validatedById, toast, onClose, onResolved]);

  const requestReject = useCallback(() => {
    if (!rejectReason.trim()) {
      setRejectError("Ingresá un motivo para rechazar la recepción.");
      return;
    }
    setRejectError(null);
    setRejectConfirmOpen(true);
  }, [rejectReason]);

  const confirmReject = useCallback(async () => {
    if (rejecting || validating) return;
    setRejectConfirmOpen(false);
    setRejecting(true);
    setRejectError(null);
    try {
      await rejectReception(reception.id, rejectReason.trim());
      toast.success("Recepción rechazada", "Se registró el motivo del rechazo.");
      onClose();
      await onResolved?.("reject");
    } catch (err) {
      const message = describeReceptionError(err);
      setRejectError(message);
      toast.error(message);
    } finally {
      setRejecting(false);
    }
  }, [reception.id, rejecting, validating, rejectReason, toast, onClose, onResolved]);

  const hasItems = reception.items.length > 0;
  const isPending = reception.status === "PENDIENTE_VALIDACION";
  const showResolutionControls = canResolve && isPending;
  const entityLabel = isClientView ? "Ingreso" : "Recepción";

  return (
    <>
      <Drawer
        open
        onClose={() => (validating || rejecting ? undefined : onClose())}
        title={`${entityLabel} · ${reception.clientName}`}
        subtitle={fmtDate(reception.date)}
        widthClass="max-w-2xl"
        footer={
          showResolutionControls ? (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={onClose} disabled={validating || rejecting}>
                Cerrar
              </Button>
              <Button variant="danger" onClick={requestReject} disabled={validating || rejecting}>
                <XIcon className="h-4 w-4" />
                Rechazar
              </Button>
              <Button onClick={() => void handleValidate()} disabled={validating || rejecting}>
                <CheckIcon className="h-4 w-4" />
                {validating ? "Validando…" : "Validar"}
              </Button>
            </div>
          ) : (
            <div className="flex justify-end">
              <Button variant="secondary" onClick={onClose}>
                Cerrar
              </Button>
            </div>
          )
        }
      >
        <div className="space-y-5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-agro-border bg-base-subtle/40 px-4 py-3">
            <StatusBadge status={reception.status} map={RECEPTION_BADGE} />
            <span className="text-sm text-ink-soft">
              {reception.clientName} · {fmtDate(reception.date)}
            </span>
          </div>

          {reception.status === "RECHAZADA" && reception.rejectionReason && (
            <Alert tone="error" title="Motivo de rechazo">
              {reception.rejectionReason}
            </Alert>
          )}

          {validateError && <Alert tone="error">{validateError}</Alert>}

          <div>
            <h4 className="mb-2 text-sm font-semibold text-ink">Insumos declarados</h4>
            {!hasItems ? (
              <p className="rounded-lg border border-dashed border-agro-border px-3 py-4 text-center text-sm text-ink-soft">
                {isClientView ? "Este ingreso" : "Esta recepción"} no tiene insumos.
              </p>
            ) : (
              <ul className="divide-y divide-agro-border rounded-lg border border-agro-border">
                {reception.items.map((item: ReceptionItemDTO) => {
                  const raw = validatedById[item.inputId] ?? "";
                  const parsed = Number(raw);
                  const hasValue = raw !== "" && Number.isFinite(parsed);
                  const variance = hasValue ? parsed - item.quantity : null;
                  return (
                    <li key={item.inputId} className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">{item.inputName}</p>
                          <p className="mt-0.5 text-xs text-ink-faint">
                            Declarado:{" "}
                            <span className="op-num font-semibold text-ink-soft">
                              {numberFmt.format(item.quantity)} {item.unit}
                            </span>
                          </p>
                        </div>

                        {showResolutionControls ? (
                          <div className="flex items-end gap-3">
                            <div className="w-36">
                              <TextField
                                label="Validado"
                                type="number"
                                min="0"
                                step="any"
                                value={raw}
                                onChange={(e) =>
                                  setValidatedById((prev) => ({
                                    ...prev,
                                    [item.inputId]: e.target.value,
                                  }))
                                }
                              />
                            </div>
                            <span
                              className={`pb-2.5 text-xs font-semibold ${
                                variance === null ? "text-ink-faint" : varianceTone(variance)
                              }`}
                            >
                              {variance === null
                                ? "—"
                                : `${variance > 0 ? "+" : ""}${numberFmt.format(variance)} ${item.unit}`}
                            </span>
                          </div>
                        ) : (
                          <div className="text-right">
                            {item.validatedQuantity === null ? (
                              <p className="text-sm text-ink-soft">Sin validar</p>
                            ) : (
                              <p className="op-num text-title font-semibold text-ink">
                                {numberFmt.format(item.validatedQuantity)}
                                <span className="ml-1 text-xs font-medium text-ink-faint">
                                  {item.unit}
                                </span>
                              </p>
                            )}
                            {item.variance !== null && (
                              <p className={`mt-0.5 text-xs font-semibold ${varianceTone(item.variance)}`}>
                                Diferencia {item.variance > 0 ? "+" : ""}
                                {numberFmt.format(item.variance)} {item.unit}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div>
            <h4 className="mb-2 text-sm font-semibold text-ink">Fotos</h4>
            <ReceptionPhotoGallery photos={photos} loading={photosLoading} />
          </div>

          {showResolutionControls && (
            <div className="rounded-lg border border-agro-border bg-base-subtle/40 p-4">
              <h4 className="text-sm font-semibold text-ink">Rechazar recepción</h4>
              <p className="mt-0.5 text-xs text-ink-soft">
                El rechazo no modifica el stock y queda registrado con su motivo.
              </p>
              {rejectError && (
                <Alert tone="error" className="mt-3">
                  {rejectError}
                </Alert>
              )}
              <div className="mt-3">
                <TextareaField
                  label="Motivo"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Ej: la cantidad declarada no coincide con el remito"
                  disabled={validating || rejecting}
                />
              </div>
            </div>
          )}
        </div>
      </Drawer>

      <ConfirmDialog
        open={rejectConfirmOpen}
        onClose={() => setRejectConfirmOpen(false)}
        onConfirm={() => void confirmReject()}
        title="Rechazar recepción"
        message={
          <>
            ¿Confirmás el rechazo de la recepción de <strong>{reception.clientName}</strong> del{" "}
            {fmtDate(reception.date)}? El motivo quedará registrado.
          </>
        }
        confirmLabel="Rechazar"
        loading={rejecting}
        tone="danger"
      />
    </>
  );
}

/**
 * Shared slide-over drawer to inspect a stock reception (declared items,
 * photos, adjustable validated quantities) before validating or rejecting it.
 */
export function ReceptionReviewDrawer({
  reception,
  ...rest
}: ReceptionReviewDrawerProps) {
  if (!reception) return null;
  return <ReceptionReviewDrawerInner key={reception.id} reception={reception} {...rest} />;
}
