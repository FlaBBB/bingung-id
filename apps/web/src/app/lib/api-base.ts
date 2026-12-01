/**
 * The playground API base. One constant, so the prefix never drifts between call sites.
 *
 * The prototype shares the product API: `/api/topics`, `/api/build`, `/api/ingest/*`. The web app
 * has no import path into the API package (they are separate builds), so this one string is the
 * contract between them.
 */
export const API_BASE = "/api";

/** `/playground-test/api/extract` for `"/extract"`. */
export const apiUrl = (path: string): string => `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
