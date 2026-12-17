/**
 * The URL a reception photo is served from (H63): the authenticated,
 * tenant-scoped `GET /receptions/:id/photos/:photoId/file` route. Every API
 * response that exposes a reception photo builds its URL here, never from the
 * stored file path.
 */
export function receptionPhotoUrl(
  receptionId: string,
  photoId: string,
): string {
  return `/receptions/${encodeURIComponent(receptionId)}/photos/${encodeURIComponent(photoId)}/file`;
}
