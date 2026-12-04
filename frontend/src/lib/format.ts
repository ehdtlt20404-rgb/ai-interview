/** "2026-12-04T15:00:20.48" → "2026-12-04 15:00" */
export function formatDateTime(iso: string): string {
  return iso.slice(0, 16).replace('T', ' ');
}
