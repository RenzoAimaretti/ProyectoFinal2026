/**
 * The URL a daily report photo is served from (S8.3): the authenticated,
 * company-scoped `GET /daily-reports/:id/photos/:photoId/file` route. Every API
 * response that exposes a daily report photo builds its URL here, never from
 * the stored file path.
 */
export function dailyReportPhotoUrl(
  dailyReportId: string,
  photoId: string,
): string {
  return `/daily-reports/${encodeURIComponent(dailyReportId)}/photos/${encodeURIComponent(photoId)}/file`;
}
