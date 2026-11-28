/**
 * Shared search utilities for consistent, case-insensitive, multi-word,
 * and phone-aware search across client-side tables and API-backed endpoints.
 */

const STRIP_DIACRITICS_RE = /[\u0300-\u036f]/g;
const PHONE_QUERY_RE = /^(?:\+?234|0)?\d{10}$/;

function stripDiacritics(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(STRIP_DIACRITICS_RE, "");
}

/**
 * Normalize a phone-like search string to its 10-digit local core
 * (e.g. "0801 234 5678", "+2348012345678", "0801-234-5678" -> "8012345678").
 * Returns null if the input does not look like a full phone number.
 */
export function normalizePhoneForSearch(raw) {
  const cleaned = String(raw ?? "").trim();
  if (!cleaned) return null;
  const compact = cleaned.replace(/[\s\-()]/g, "");
  if (!PHONE_QUERY_RE.test(compact)) return null;

  const digits = compact.replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("234")) return digits.slice(3);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}

/**
 * Clean a raw user search string: trim, collapse repeated whitespace,
 * and normalize full phone numbers so backend phone lookups succeed.
 */
export function normalizeSearchQuery(raw) {
  const collapsed = String(raw ?? "").trim().replace(/\s+/g, " ");
  if (!collapsed) return "";
  return normalizePhoneForSearch(collapsed) ?? collapsed;
}

/**
 * Convert a string to Title Case, preserving hyphenated and apostrophe names
 * (e.g. "o'connor" -> "O'Connor", "ade-ola" -> "Ade-Ola").
 */
export function toTitleCase(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/(^|[\s\-'])([a-z])/g, (_, sep, ch) => `${sep}${ch.toUpperCase()}`);
}

/**
 * Produce deduplicated casing variants for fallback against case-sensitive
 * backends. Skips redundant variants for non-alphabetic strings and emails.
 */
export function getCaseVariants(term, { preferTitleCase = false } = {}) {
  const cleaned = String(term ?? "").trim().replace(/\s+/g, " ");
  if (!cleaned) return [];
  if (!/[a-zA-Z]/.test(cleaned)) return [cleaned];

  const lower = cleaned.toLowerCase();
  if (cleaned.includes("@")) {
    return cleaned === lower ? [cleaned] : [cleaned, lower];
  }

  const title = toTitleCase(cleaned);
  const upper = cleaned.toUpperCase();
  const ordered = preferTitleCase
    ? [title, cleaned, lower, upper]
    : [cleaned, title, lower, upper];

  return [...new Set(ordered)];
}

/**
 * Tokenize a query into normalized, lowercase, diacritic-free words.
 */
export function tokenizeSearch(query) {
  const cleaned = stripDiacritics(query).trim().toLowerCase();
  if (!cleaned) return [];
  return cleaned.split(/\s+/).filter(Boolean);
}

/**
 * Default searchable fields covering worker, registration, and directory models.
 */
export function extractDefaultSearchFields(record) {
  if (!record || typeof record !== "object") return [String(record ?? "")];
  return [
    record.fullname,
    record.full_name,
    record.fullName,
    record.fullnamereverse,
    record.name,
    record.worker_name,
    record.workerName,
    record.firstname,
    record.first_name,
    record.firstName,
    record.lastname,
    record.last_name,
    record.lastName,
    record.othername,
    record.other_name,
    record.otherName,
    record.middlename,
    record.middle_name,
    record.middleName,
    record.email,
    record.phonenumber,
    record.phone_number,
    record.phoneNumber,
    record.phone,
    record.workerid,
    record.workerId,
    record.worker_id,
    record.code,
    record.accessCode,
    record.access_code,
    record.department,
    record.team,
    record.campus,
    record.role,
    record.workerrole,
    record.workerRole,
    record.district_sub_team,
    record.cluster,
    record.status,
    record.id,
  ];
}

function extractPhoneDigits(record) {
  if (!record || typeof record !== "object") return [];
  const rawPhones = [
    record.phonenumber,
    record.phone_number,
    record.phoneNumber,
    record.phone,
  ].filter(Boolean);

  const variants = [];
  for (const phone of rawPhones) {
    const digits = String(phone).replace(/\D/g, "");
    if (!digits) continue;
    variants.push(digits);
    if (digits.startsWith("234") && digits.length === 13) {
      variants.push(digits.slice(3), `0${digits.slice(3)}`);
    } else if (digits.startsWith("0") && digits.length === 11) {
      variants.push(digits.slice(1));
    } else if (digits.length === 10) {
      variants.push(`0${digits}`);
    }
  }
  return variants;
}

/**
 * Case-insensitive, diacritic-insensitive, order-independent multi-word matcher.
 * Every space-separated token in `query` must match somewhere in the record's
 * searchable fields (so "grace nw", "nwannukwu grace", and "grace chizoba nwannukwu"
 * all match "Grace Chizoba Nwannukwu").
 *
 * @param {object} record
 * @param {string} query
 * @param {object} [options]
 * @param {(record: object) => Array<unknown>} [options.getFields]
 */
export function matchesSearchQuery(record, query, options = {}) {
  const tokens = tokenizeSearch(query);
  if (tokens.length === 0) return true;

  const rawValues = options.getFields
    ? options.getFields(record)
    : extractDefaultSearchFields(record);

  const haystack = stripDiacritics(
    rawValues
      .filter((v) => v !== null && v !== undefined && v !== "")
      .join(" ")
  ).toLowerCase();

  const phoneDigits = extractPhoneDigits(record);

  return tokens.every((token) => {
    if (haystack.includes(token)) return true;

    const numericToken = token.replace(/\D/g, "");
    if (numericToken.length >= 4 && phoneDigits.length > 0) {
      const normalizedToken =
        numericToken.length === 13 && numericToken.startsWith("234")
          ? numericToken.slice(3)
          : numericToken.length === 11 && numericToken.startsWith("0")
            ? numericToken.slice(1)
            : numericToken;
      return phoneDigits.some(
        (digits) => digits.includes(numericToken) || digits.includes(normalizedToken)
      );
    }

    return false;
  });
}

/**
 * Slice an in-memory array into a standard pagination envelope.
 */
export function paginateSearchResults(rows, page = 1, limit = 50) {
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * limit;
  return {
    data: rows.slice(start, start + limit),
    pagination: {
      page: safePage,
      limit,
      total,
      totalPages,
      hasNext: safePage < totalPages,
      hasPrev: safePage > 1,
    },
  };
}

function defaultRecordKey(record, index) {
  if (!record || typeof record !== "object") return `idx:${index}`;
  const id = record.id ?? record.workerId ?? record.workerid ?? record.worker_id;
  if (id !== null && id !== undefined && id !== "") return `id:${id}`;
  if (record.email) return `email:${String(record.email).toLowerCase()}`;
  return `idx:${index}`;
}

function deduplicateRecords(rows, getRecordKey = defaultRecordKey) {
  const seen = new Set();
  const out = [];
  rows.forEach((row, index) => {
    const key = getRecordKey(row, index);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(row);
  });
  return out;
}

function orderAnchorTokens(tokens) {
  if (tokens.length <= 1) return tokens;
  // First and last tokens are most likely to match first/last name columns
  // on backends that only index firstname/lastname; try them before middle tokens.
  const ordered = [tokens[0], tokens[tokens.length - 1], ...tokens.slice(1, -1)];
  return [...new Set(ordered)];
}

/**
 * Smart server-backed search for array-returning endpoints.
 * 1. Tries the normalized query directly (1 request on the happy path).
 * 2. If 0 results on a single-word query, tries distinct casing variants
 *    (Title Case, lowercase, UPPERCASE) to handle case-sensitive backends.
 * 3. If 0 results on a multi-word query (e.g. "first last" or "first middle last"),
 *    queries anchor tokens with casing fallbacks and filters client-side with
 *    `matchesSearchQuery` so all tokens match across first, middle, and last names.
 */
export async function executeSmartSearch({
  query,
  fetchByTerm,
  getRecordKey = defaultRecordKey,
  matchesRecord = matchesSearchQuery,
}) {
  const cleaned = normalizeSearchQuery(query);
  if (!cleaned) {
    const rows = await fetchByTerm("");
    return Array.isArray(rows) ? rows : [];
  }

  const tokens = tokenizeSearch(cleaned);
  const primary = await fetchByTerm(cleaned);
  const primaryRows = Array.isArray(primary) ? primary : [];
  if (primaryRows.length > 0) return primaryRows;

  // Single-word query: try case variants (Title Case -> lowercase -> UPPERCASE)
  if (tokens.length <= 1) {
    for (const variant of getCaseVariants(cleaned).slice(1)) {
      const rows = await fetchByTerm(variant);
      if (Array.isArray(rows) && rows.length > 0) return rows;
    }
    return [];
  }

  // Multi-word query: anchor on first/last/middle tokens, then filter all tokens client-side
  for (const anchor of orderAnchorTokens(tokens)) {
    let candidates = [];
    for (const variant of getCaseVariants(anchor, { preferTitleCase: true })) {
      const rows = await fetchByTerm(variant);
      if (Array.isArray(rows) && rows.length > 0) {
        candidates = rows;
        break;
      }
    }
    if (candidates.length === 0) continue;

    const matched = deduplicateRecords(
      candidates.filter((record) => matchesRecord(record, cleaned)),
      getRecordKey
    );
    if (matched.length > 0) return matched;
  }

  return [];
}

/**
 * Smart server-backed search for paginated endpoints ({ data, pagination }).
 * Uses server pagination on single-word hits (including case-variant fallbacks),
 * and collects + client-filters + paginates only when a multi-word query returns
 * 0 rows from the server.
 */
export async function executeSmartPaginatedSearch({
  query,
  page = 1,
  limit = 50,
  fetchPageByTerm,
  fetchAllByTerm,
  getRecordKey = defaultRecordKey,
  matchesRecord = matchesSearchQuery,
}) {
  const cleaned = normalizeSearchQuery(query);
  if (!cleaned) {
    return fetchPageByTerm("", { page, limit });
  }

  const tokens = tokenizeSearch(cleaned);
  const primary = await fetchPageByTerm(cleaned, { page, limit });
  if (Array.isArray(primary?.data) && primary.data.length > 0) {
    return primary;
  }

  // Single-word query: try case variants with native server pagination
  if (tokens.length <= 1) {
    for (const variant of getCaseVariants(cleaned).slice(1)) {
      const res = await fetchPageByTerm(variant, { page, limit });
      if (Array.isArray(res?.data) && res.data.length > 0) return res;
    }
    return primary;
  }

  // Multi-word query: collect candidates for an anchor token, filter all tokens, then paginate
  const fetchAll = fetchAllByTerm ?? (async (term) => (await fetchPageByTerm(term, { page: 1, limit: 100 }))?.data ?? []);
  for (const anchor of orderAnchorTokens(tokens)) {
    let candidates = [];
    for (const variant of getCaseVariants(anchor, { preferTitleCase: true })) {
      const rows = await fetchAll(variant);
      if (Array.isArray(rows) && rows.length > 0) {
        candidates = rows;
        break;
      }
    }
    if (candidates.length === 0) continue;

    const matched = deduplicateRecords(
      candidates.filter((record) => matchesRecord(record, cleaned)),
      getRecordKey
    );
    if (matched.length > 0) {
      return paginateSearchResults(matched, page, limit);
    }
  }

  return primary;
}
