/**
 * Export helpers — the client half of the list export (REQUIREMENTS.md §6).
 *
 * The server owns the list computation (GET /__agent/export); this module
 * only builds the request URL and the download filename, so both stay pure
 * and unit-testable.
 */

/** The four exportable swipe lists (REQUIREMENTS.md §6). */
export const EXPORT_LISTS = ['unswiped', 'swiped', 'liked', 'disliked'] as const;

export type ExportList = (typeof EXPORT_LISTS)[number];

/** The supported export formats. */
export const EXPORT_FORMATS = ['json', 'csv'] as const;

export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/**
 * Builds the export request URL for the active category/key.
 */
export function buildExportUrl(
  category: string,
  key: string,
  list: ExportList,
  format: ExportFormat
): string {
  const qs = [
    `category=${encodeURIComponent(category)}`,
    `key=${encodeURIComponent(key)}`,
    `list=${encodeURIComponent(list)}`,
    `format=${encodeURIComponent(format)}`,
  ].join('&');
  return `/__agent/export?${qs}`;
}

/**
 * Builds a sane download filename: `swipe-<category>-<key slug>-<list>.<ext>`.
 * Long keys are truncated so the name stays readable in the download bar.
 */
export function exportFileName(
  category: string,
  key: string,
  list: ExportList,
  format: ExportFormat
): string {
  const slug =
    key
      .normalize('NFD')
      .replace(/\p{M}+/gu, '') // combining marks: ü → u, no holes in the slug
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-') // keep Unicode letters/digits (Иван stays readable)
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/g, '') || 'list';
  return `swipe-${category}-${slug}-${list}.${format}`;
}
