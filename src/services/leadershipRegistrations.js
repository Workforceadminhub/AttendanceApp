import apiRequest from "../utils/apiClient";
import { executeSmartPaginatedSearch, normalizeSearchQuery } from "../utils/search";
import { PUBLIC_LOOKUP_HINT, PUBLIC_SUBMIT_ERROR } from "../utils/safeMessages";

/**
 * Look up a worker by exact phone number (public, no auth).
 * Returns { fullName, email, phoneNumber, campus, leadershipRole } or throws on 404/error.
 * Backend: GET /api/workers/lookup?phone=xxx
 */
export const lookupWorkerByPhone = async (phone) => {
  // Send exactly what the user typed - backend accepts all formats:
  // 08152957065 | 8152957065 | 2348152957065 | +2348152957065
  const trimmed = phone.trim();
  const response = await apiRequest(
    "GET",
    "/api/workers/lookup",
    { phone: trimmed },
    undefined,
    false
  );
  if (!response || response.error) {
    throw new Error(PUBLIC_LOOKUP_HINT);
  }
  return response.data ?? response;
};

/**
 * Submit a public leadership training registration (no auth required).
 * Backend: POST /api/leadership-registrations
 */
export const submitRegistration = async (data) => {
  const response = await apiRequest(
    "POST",
    "/api/leadership-registrations",
    data,
    undefined,
    false // public endpoint - no Bearer token
  );
  if (!response || response.error) {
    throw new Error(PUBLIC_SUBMIT_ERROR);
  }
  return response;
};

/**
 * Fetch registrations for admin view (auth required).
 * Supports server-side filtering + pagination.
 * Backend: GET /super/admin/leadership-registrations?page=1&limit=15&campus=Gbagada&course=BLC&search=Ayodeji
 *
 * Returns: { data: [...], pagination: { page, limit, total, totalPages, hasNext, hasPrev } }
 */
export const fetchRegistrations = async ({ page = 1, limit = 15, campus, course, search } = {}) => {
  const fetchPageByTerm = async (term, paging = { page, limit }) => {
    const params = { page: paging.page, limit: paging.limit };
    if (campus && campus !== "All Campuses") params.campus = campus;
    if (course && course !== "All Courses") params.course = course;
    if (term) params.search = term;

    const response = await apiRequest(
      "GET",
      "/api/super/admin/leadership-registrations",
      params
    );
    if (!response || response.error) {
      throw new Error(response?.error || "Failed to load registrations.");
    }
    return {
      data: response.data ?? [],
      pagination: response.pagination ?? {
        page: paging.page,
        limit: paging.limit,
        total: (response.data ?? []).length,
        totalPages: 1,
        hasNext: false,
        hasPrev: false,
      },
    };
  };

  const cleanedSearch = normalizeSearchQuery(search);
  if (!cleanedSearch) {
    return fetchPageByTerm("", { page, limit });
  }

  return executeSmartPaginatedSearch({
    query: cleanedSearch,
    page,
    limit,
    fetchPageByTerm,
    fetchAllByTerm: async (term) => {
      const first = await fetchPageByTerm(term, { page: 1, limit: 100 });
      const rows = [...first.data];
      const totalPages = first.pagination?.totalPages ?? 1;
      for (let p = 2; p <= totalPages; p += 1) {
        const next = await fetchPageByTerm(term, { page: p, limit: 100 });
        rows.push(...next.data);
      }
      return rows;
    },
  });
};
