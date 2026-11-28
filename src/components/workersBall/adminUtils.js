import { format } from "date-fns";
import { matchesSearchQuery } from "../../utils/search";

export const PAGE_SIZE = 25;

export function formatDateSafe(raw, pattern = "dd MMM yyyy, h:mm a") {
  if (!raw) return "-";
  try {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? "-" : format(d, pattern);
  } catch {
    return "-";
  }
}

/**
 * Multi-word search matcher: every space-separated token in `query` must appear
 * somewhere in the worker's searchable fields (so "grace nw" matches "Grace Chizoba Nwannukwu").
 */
export function matchesMultiWordSearch(record, query) {
  return matchesSearchQuery(record, query);
}
