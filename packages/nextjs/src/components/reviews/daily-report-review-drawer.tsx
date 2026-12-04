"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Drawer, EmptyState, StatusBadge } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/feedback";
import { AlertIcon, CameraIcon } from "@/components/ui/icons";
import {
  ApiError,
  approveDailyReport,
  assetUrl,
  getDailyReport,
  listDailyReportPhotos,
  rejectDailyReport,
  type DailyReportDTO,
  type PhotoDTO,
} from "@/api/client";

/* ------------------------------------------------------------------ */
/* Formatting & error helpers                                          */
/* ------------------------------------------------------------------ */

const dateFmt = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const dateTimeFmt = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value.slice(0, 10) : dateFmt.format(d);
}

function fmtDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : dateTimeFmt.format(d);
}

function fmtNumber(value: number | null | undefined): string {
  return typeof value === "number" ? value.toLocaleString("es-AR") : "—";
}

type ActionFeedback = { message: string; refresh: boolean };

function describeDailyReportError(err: unknown): ActionFeedback {
  if (err instanceof ApiError) {
    if (err.code === "INSUFFICIENT_STOCK") {
      const body = (err.body ?? null) as {
        message?: string;
        required?: number;
        available?: number;
      } | null;
      const detail =
        body && typeof body.required === "number" && typeof body.available === "number"
          ? `se requieren ${fmtNumber(body.required)} y hay ${fmtNumber(body.available)} disponibles.`
          : body?.message ?? "el stock del cliente no alcanza para aprobar este parte.";
      return { message: `Stock insuficiente: ${detail}`, refresh: false };
    }
    if (err.status === 409) {
      return { message: "El parte ya fue resuelto por otra persona.", refresh: true };
    }
    if (err.status === 404) {
      return { message: "El parte ya no existe o fue eliminado.", refresh: true };
    }
    if (err.status === 401) {
      return { message: "Tu sesión expiró. Volvé a iniciar sesión.", refresh: false };
    }
    if (err.status === 403) {
      return { message: "Tu rol no tiene permiso para resolver esta acción.", refresh: false };
    }
    return { message: `No se pudo completar la acción (código ${err.status}).`, refresh: false };
  }
  return { message: "Ocurrió un error inesperado. Intentá nuevamente.", refresh: false };
}

/* ------------------------------------------------------------------ */
/* Notebook viewer (shared between dashboard queue and approval inbox) */
/* ------------------------------------------------------------------ */

function NotebookRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-ink-faint">{label}</p>
      <p className="mt-0.5 text-sm font-medium text-ink">{value || "—"}</p>
    </div>
  );
}

function PhotoStrip({ photos }: { photos: PhotoDTO[] }) {
  if (photos.length === 0) {
    return (
      <EmptyState
        icon={<CameraIcon />}
        title="Sin fotos adjuntas"
        subtitle="No se adjuntaron fotos en este parte."
      />
    );
  }

  const ordered = [...photos].sort((a, b) => a.orderIndex - b.orderIndex);

  return (
    <div className="flex gap-3 overflow-x-auto pb-1">
      {ordered.map((p, idx) => {
        const isRenderable =
          /^https?:\/\//i.test(p.localPath) ||
          p.localPath.startsWith("/uploads/") ||
          p.localPath.startsWith("data:image/");

        if (isRenderable) {
          const resolved = assetUrl(p.localPath);
          const img = (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={resolved}
              alt={`Foto ${idx + 1} del parte`}
              className="h-28 w-40 shrink-0 rounded-lg border border-agro-border object-cover transition-opacity hover:opacity-90"
            />
          );

          if (p.localPath.startsWith("data:image/")) {
            return <div key={p.id}>{img}</div>;
          }

          return (
            <a
              key={p.id}
              href={resolved}
              target="_blank"
              rel="noopener noreferrer"
              title="Abrir foto en tamaño completo"
              className="shrink-0"
            >
              {img}
            </a>
          );
        }

        const fileName = p.localPath.split(/[\\/]/).pop() || p.localPath;
        return (
          <div
            key={p.id}
            title={p.localPath}
            className="flex h-28 w-40 shrink-0 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-agro-border bg-base-subtle/40 p-3 text-center"
          >
            <span className="text-ink-faint">
              <CameraIcon />
            </span>
            <span className="w-full truncate text-xs font-medium text-ink-soft">{fileName}</span>
          </div>
        );
      })}
    </div>
  );
}

export function DailyReportNotebook({
  report,
  photos,
  canResolve = true,
  rejectReason,
  onRejectReasonChange,
  onApprove,
  onReject,
  pending,
  actionError,
}: {
  report: DailyReportDTO;
  photos: PhotoDTO[];
  canResolve?: boolean;
  rejectReason: string;
  onRejectReasonChange: (value: string) => void;
  onApprove: () => void;
  onReject: () => void;
  pending: "approve" | "reject" | null;
  actionError: string | null;
}) {
  return (
    <div>
      {/* Notebook header */}
      <div className="paper-page border-b border-agro-border px-6 py-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-ink-faint">
              Parte de trabajo · cuaderno digital
            </p>
            <h3 className="mt-1 text-xl font-semibold tracking-tight text-ink">
              {report.laborTypeName}
            </h3>
            <p className="text-sm text-ink-soft">
              {report.farmName} · {report.lotName} · {report.clientName}
            </p>
          </div>
          <StatusBadge status={report.status} />
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
          <NotebookRow label="Fecha" value={fmtDate(report.date)} />
          <NotebookRow label="Firma / Cliente" value={report.clientName} />
          <NotebookRow label="Campo / Lote" value={`${report.farmName} · ${report.lotName}`} />
          <NotebookRow label="Labor" value={report.laborTypeName} />
          <NotebookRow label="Operario" value={report.operatorName} />
          <NotebookRow label="Empresa" value={report.companyName} />
          {report.crop ? <NotebookRow label="Cultivo" value={report.crop} /> : null}
          {report.campaign ? <NotebookRow label="Campaña" value={report.campaign} /> : null}
        </div>
      </div>

      {/* Work amounts */}
      <div
        className={`grid grid-cols-2 gap-4 border-b border-agro-border px-6 py-5 ${
          typeof report.harvestedKg === "number" ? "sm:grid-cols-3" : ""
        }`}
      >
        <div className="rounded-card-lg border border-agro-border bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
            Hectáreas trabajadas
          </p>
          <p className="op-num mt-1 text-3xl font-bold tracking-tight text-ink">
            {fmtNumber(report.hectares)}
            <span className="ml-1 text-sm font-semibold text-ink-faint">ha</span>
          </p>
        </div>
        <div className="rounded-card-lg border border-agro-border bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
            Horas de labor
          </p>
          <p className="op-num mt-1 text-3xl font-bold tracking-tight text-ink">
            {fmtNumber(report.hours)}
            <span className="ml-1 text-sm font-semibold text-ink-faint">hs</span>
          </p>
        </div>
        {typeof report.harvestedKg === "number" && (
          <div className="col-span-2 rounded-card-lg border border-agro-border bg-card p-4 sm:col-span-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
              Cosecha registrada
            </p>
            <p className="op-num mt-1 text-3xl font-bold tracking-tight text-ink">
              {fmtNumber(Math.round((report.harvestedKg / 1000) * 10) / 10)}
              <span className="ml-1 text-sm font-semibold text-ink-faint">tn</span>
            </p>
            {report.hectares > 0 && (
              <p className="op-num mt-1 text-xs text-ink-soft">
                {fmtNumber(Math.round((report.harvestedKg / report.hectares / 100) * 10) / 10)} qq/ha ·{" "}
                {fmtNumber(Math.round(report.harvestedKg / report.hectares))} kg/ha
              </p>
            )}
          </div>
        )}
      </div>

      {/* Inputs table */}
      <section className="border-b border-agro-border px-6 py-5">
        <div className="mb-3 flex items-center justify-between">
          <h4 className="text-sm font-semibold text-ink">Insumos aplicados</h4>
          <Badge tone="slate">{report.items.length}</Badge>
        </div>
        {report.items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-agro-border px-3 py-4 text-center text-sm text-ink-soft">
            Sin insumos registrados.
          </p>
        ) : (
          <div className="overflow-hidden rounded-lg border border-agro-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-base-subtle/60 text-xs uppercase tracking-wider text-ink-faint">
                <tr>
                  <th className="px-3 py-2 font-semibold">Insumo</th>
                  <th className="px-3 py-2 text-right font-semibold">Cantidad</th>
                  <th className="px-3 py-2 font-semibold">Unidad</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-agro-border">
                {report.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-3 py-2 font-medium text-ink">{item.inputName}</td>
                    <td className="op-num px-3 py-2 text-right text-ink">{fmtNumber(item.quantity)}</td>
                    <td className="px-3 py-2 text-ink-soft">{item.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Photos */}
      <section className="border-b border-agro-border px-6 py-5">
        <h4 className="text-sm font-semibold text-ink">Fotos del parte</h4>
        <div className="mt-3">
          <PhotoStrip photos={photos} />
        </div>
      </section>

      {/* Resolution state */}
      {report.status === "RECHAZADO" && (
        <div className="border-b border-agro-border bg-agro-earth/10 px-6 py-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-agro-earth-dark">
            Parte rechazado
          </p>
          {report.rejectionReason && (
            <p className="mt-1 text-sm text-ink">{report.rejectionReason}</p>
          )}
        </div>
      )}

      {report.status === "APROBADO" && (
        <div className="border-b border-agro-border bg-agro-green/10 px-6 py-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-agro-green-dark">
            Parte aprobado
          </p>
          <p className="mt-1 text-sm text-ink">
            {report.approvedByName ? `Por ${report.approvedByName}` : "Aprobado"}
            {report.approvedAt ? ` · ${fmtDateTime(report.approvedAt)}` : ""}
          </p>
        </div>
      )}

      {/* Actions */}
      {canResolve && report.status === "PENDIENTE_APROBACION" && (
        <section className="px-6 py-5">
          <h4 className="text-sm font-semibold text-ink">Resolver parte</h4>
          <p className="mt-1 text-sm text-ink-soft">
            Aprobá el parte o rechazalo indicando un motivo.
          </p>

          {actionError && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-agro-earth/40 bg-agro-earth/10 px-3 py-2.5 text-sm text-agro-earth-dark"
            >
              <span className="mt-0.5 shrink-0">
                <AlertIcon className="h-4 w-4" />
              </span>
              <span>{actionError}</span>
            </div>
          )}

          <label
            htmlFor="daily-report-reject-reason"
            className="mt-4 block text-xs font-semibold text-ink-faint"
          >
            Motivo de rechazo
          </label>
          <textarea
            id="daily-report-reject-reason"
            rows={3}
            value={rejectReason}
            onChange={(e) => onRejectReasonChange(e.target.value)}
            placeholder="Ej: las hectáreas no coinciden con la orden de trabajo"
            disabled={pending !== null}
            className="mt-1.5 w-full resize-none rounded-lg border border-agro-border bg-card px-3 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-agro-green/40 disabled:opacity-60"
          />

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button variant="danger" onClick={onReject} disabled={pending !== null}>
              {pending === "reject" ? "Rechazando…" : "Rechazar"}
            </Button>
            <Button variant="primary" onClick={onApprove} disabled={pending !== null}>
              {pending === "approve" ? "Aprobando…" : "Aprobar"}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-4 p-6">
      <div className="skeleton h-6 w-1/3" />
      <div className="skeleton h-24 w-full" />
      <div className="skeleton h-40 w-full" />
      <div className="skeleton h-28 w-full" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Drawer wrapper                                                      */
/* ------------------------------------------------------------------ */

export type DailyReportReviewDrawerProps = {
  reportId: string | null;
  canResolve?: boolean;
  closeOnResolve?: boolean;
  onClose: () => void;
  onResolved?: (report: DailyReportDTO, action: "approve" | "reject") => void | Promise<void>;
};

function DailyReportReviewDrawerInner({
  reportId,
  canResolve = true,
  closeOnResolve = true,
  onClose,
  onResolved,
}: {
  reportId: string;
  canResolve?: boolean;
  closeOnResolve?: boolean;
  onClose: () => void;
  onResolved?: (report: DailyReportDTO, action: "approve" | "reject") => void | Promise<void>;
}) {
  const toast = useToast();
  const [detail, setDetail] = useState<DailyReportDTO | null>(null);
  const [photos, setPhotos] = useState<PhotoDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [pending, setPending] = useState<"approve" | "reject" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let alive = true;

    (async () => {
      const [detailRes, photosRes] = await Promise.allSettled([
        getDailyReport(reportId),
        listDailyReportPhotos(reportId),
      ]);
      if (!alive) return;

      if (detailRes.status === "fulfilled") {
        setDetail(detailRes.value);
        setDetailError(null);
      } else {
        setDetailError(describeDailyReportError(detailRes.reason).message);
      }

      if (photosRes.status === "fulfilled") {
        setPhotos(photosRes.value);
      } else {
        setPhotos([]);
      }

      setLoading(false);
    })();

    return () => {
      alive = false;
    };
  }, [reportId, reloadTick]);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setDetailError(null);
    setReloadTick((t) => t + 1);
  }, []);

  const performApprove = useCallback(async () => {
    if (!detail || pending) return;
    setPending("approve");
    setActionError(null);
    try {
      const updated = await approveDailyReport(detail.id);
      toast.success("Parte aprobado", `${detail.farmName} · ${detail.lotName}`);
      await onResolved?.(updated, "approve");
      if (closeOnResolve) {
        onClose();
      } else {
        setLoading(true);
        setDetailError(null);
        setReloadTick((t) => t + 1);
      }
    } catch (err) {
      const feedback = describeDailyReportError(err);
      setActionError(feedback.message);
      toast.error(feedback.message);
      if (feedback.refresh) {
        if (detail) await onResolved?.(detail, "approve");
        setLoading(true);
        setReloadTick((t) => t + 1);
      }
    } finally {
      setPending(null);
    }
  }, [detail, pending, toast, onResolved, closeOnResolve, onClose]);

  const performReject = useCallback(async () => {
    if (!detail || pending) return;
    const reason = rejectReason.trim();
    if (!reason) {
      setActionError("Ingresá un motivo para rechazar el parte.");
      return;
    }
    setPending("reject");
    setActionError(null);
    try {
      const updated = await rejectDailyReport(detail.id, reason);
      toast.success("Parte rechazado", `${detail.farmName} · ${detail.lotName}`);
      setRejectReason("");
      await onResolved?.(updated, "reject");
      if (closeOnResolve) {
        onClose();
      } else {
        setLoading(true);
        setDetailError(null);
        setReloadTick((t) => t + 1);
      }
    } catch (err) {
      const feedback = describeDailyReportError(err);
      setActionError(feedback.message);
      toast.error(feedback.message);
      if (feedback.refresh) {
        if (detail) await onResolved?.(detail, "reject");
        setLoading(true);
        setReloadTick((t) => t + 1);
      }
    } finally {
      setPending(null);
    }
  }, [detail, pending, rejectReason, toast, onResolved, closeOnResolve, onClose]);

  return (
    <Drawer
      open
      onClose={onClose}
      title={detail ? detail.laborTypeName : "Parte de trabajo"}
      subtitle={detail ? `${detail.farmName} · ${detail.lotName}` : "Cargando parte…"}
      widthClass="max-w-3xl"
    >
      {loading ? (
        <DetailSkeleton />
      ) : detailError && !detail ? (
        <div role="alert" className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <span className="text-agro-earth-dark">
            <AlertIcon className="h-6 w-6" />
          </span>
          <p className="text-sm font-medium text-agro-earth-dark">{detailError}</p>
          <Button variant="secondary" onClick={retryLoad}>
            Reintentar
          </Button>
        </div>
      ) : detail ? (
        <DailyReportNotebook
          report={detail}
          photos={photos}
          canResolve={canResolve}
          rejectReason={rejectReason}
          onRejectReasonChange={setRejectReason}
          onApprove={() => void performApprove()}
          onReject={() => void performReject()}
          pending={pending}
          actionError={actionError}
        />
      ) : null}
    </Drawer>
  );
}

/**
 * Shared slide-over drawer to inspect a daily report (inputs, photos, work metrics)
 * before approving or rejecting it.
 */
export function DailyReportReviewDrawer({
  reportId,
  ...rest
}: DailyReportReviewDrawerProps) {
  if (!reportId) return null;
  return <DailyReportReviewDrawerInner key={reportId} reportId={reportId} {...rest} />;
}
