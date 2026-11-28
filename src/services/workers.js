import { DEFAULT_PAGE_LIMIT, FETCH_ALL_PAGE_LIMIT, fetchAllPages, unwrapPaginated, extractPaginationMeta } from "../utils/pagination.js";
import { filterWorkersByPlacement } from "../utils/filterWorkers";
import { getNextSunday } from "../utils/getDate";
import apiRequest from "../utils/apiClient";
import { resolveDepartmentParams, departmentNameForApi } from "../utils/routeObject";
import {
  executeSmartSearch,
  executeSmartPaginatedSearch,
  normalizeSearchQuery,
  paginateSearchResults,
} from "../utils/search";
// import { WORKER_STATUS } from "../utils/enums";

// Legacy positional permission arguments are ignored to keep existing callers compatible.
// The API scopes every role using the Bearer access token.
export const fetchWorkers = async (department, activeDate, _permissions, search = "") => {
  const dateForAttendance = activeDate || getNextSunday();
  const baseParams = {
    department: departmentNameForApi(department),
    activeDate: dateForAttendance,
    isAdmin: false,
  };

  const cleanedSearch = normalizeSearchQuery(search);
  if (!cleanedSearch) {
    return requestAllWorkerPages("/api/workers", baseParams);
  }

  return executeSmartSearch({
    query: cleanedSearch,
    fetchByTerm: (term) =>
      requestAllWorkerPages("/api/workers", {
        ...baseParams,
        ...(term ? { search: term } : {}),
      }),
  });
};

export const fetchUnmarkedWorkers = async (team, activeDate) => {
  const dateForAttendance = activeDate || getNextSunday();
  return requestAllWorkerPages("/api/unmarked/workers", {
    team,
    activeDate: dateForAttendance,
  });
};

/**
 * Every admin worker in scope. Pass `first`, a page-1 result fetched with
 * FETCH_ALL_PAGE_LIMIT, to reuse it instead of requesting page 1 again.
 */
export const fetchAdminWorkers = async (team, activeGroup, activeDate, search = "", _permissions = [], { signal, first } = {}) => {
  const baseParams = {
    team,
    activeGroup,
    activeDate,
    isAdmin: true,
  };

  const cleanedSearch = normalizeSearchQuery(search);
  if (!cleanedSearch) {
    return requestAllWorkerPages("/api/workers", baseParams, { signal, first });
  }

  return executeSmartSearch({
    query: cleanedSearch,
    fetchByTerm: (term) =>
      requestAllWorkerPages(
        "/api/workers",
        { ...baseParams, ...(term ? { search: term } : {}) },
        { signal, first: term === cleanedSearch ? first : undefined }
      ),
  });
};

/** One server page of admin workers plus normalized pagination metadata. */
export const fetchAdminWorkersPage = async (
  team,
  activeGroup,
  activeDate,
  _permissions = [],
  { page = 1, limit = FETCH_ALL_PAGE_LIMIT, search = "", signal } = {}
) => {
  const baseParams = {
    team,
    activeGroup,
    activeDate,
    isAdmin: true,
  };

  const fetchPageByTerm = async (term, paging = { page, limit }) => {
    const params = {
      ...baseParams,
      page: paging.page,
      limit: paging.limit,
      ...(term ? { search: term } : {}),
    };
    const response = await apiRequest("GET", "/api/workers", params, signal ? { signal } : undefined);
    if (!response || response.error) throw new Error(response?.error || "Failed to fetch workers");
    return unwrapPaginated(response, paging);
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
    fetchAllByTerm: (term) =>
      requestAllWorkerPages("/api/workers", { ...baseParams, ...(term ? { search: term } : {}) }, { signal }),
  });
};

/**
 * Number of admin workers in a scope. Asks for a one-row page and reads the
 * server's total instead of downloading every worker; walks all pages only
 * when the response carries no total.
 */
export const countAdminWorkers = async (team, activeGroup, activeDate, _permissions = []) => {
  const params = {
    team,
    activeGroup,
    activeDate,
    isAdmin: true,
    page: 1,
    limit: 1,
  };
  const response = await apiRequest("GET", "/api/workers", params);
  if (!response || response.error) throw new Error(response?.error || "Failed to fetch workers");
  const meta = extractPaginationMeta(response);
  const total = Number(meta?.total ?? meta?.count);
  if (meta && (meta.total != null || meta.count != null) && Number.isFinite(total)) return total;
  const rows = await fetchAdminWorkers(team, activeGroup, activeDate, "");
  return rows.length;
};

export const addNewWorker = async (worker) => {
  const payload = { ...worker };
  const clusterVal = (worker?.cluster || worker?.district_sub_team || "").trim();
  if (clusterVal) {
    payload.cluster = clusterVal;
    payload.district_sub_team = clusterVal;
  } else {
    delete payload.cluster;
    delete payload.district_sub_team;
  }
  // This is a public endpoint, no authentication required
  const response = await apiRequest("POST", "/api/workers/add", payload, undefined, false);
  if (!response || response.error) {
    throw new Error(response?.error || response?.message || "Failed to add new worker");
  }
  return response.data || response;
};

export const removeWorker = async (workerid, deleteData) => {
  const res = await apiRequest("PUT", `/api/workers/requestDelete`, {
    workerid,
    deleteData,
  });
  if (!res || res.error) {
    throw new Error(res?.error || "Failed to remove worker");
  }
  return res.data;
};

const filterByStatus = (workers, status) => {
  if (status === "PENDING_ADD") {
    return workers.filter(
      (w) =>
        w.status === "PENDING_ADD" ||
        w.status === "pending_add" ||
        w.status === "unknown" ||
        !w.status
    );
  }
  return workers.filter(
    (w) =>
      w.status === "PENDING_DELETE" || w.status === "pending_delete"
  );
};

const requestPendingWorkers = async (status, page, limit) => {
  let result;
  try {
    // Some deployments use this path for all admin levels.
    result = await apiRequest("GET", "/api/super/admin/workers", {
      status,
      limit,
      page,
      sortBy: "id",
    });
  } catch (e) {
    // Fallback for deployments that expose a generic admin path.
    result = await apiRequest("GET", "/api/admin/workers", {
      status,
      limit,
      page,
      sortBy: "id",
    });
  }

  if (!result || result.error) throw new Error(result?.error || "Failed to fetch pending workers");
  return result;
};

const fetchPendingWorkers = async (status, page = 1, limit = 100) => {
  const result = await requestPendingWorkers(status, page, limit);
  const unwrapped = unwrapPaginated(result, { page, limit });
  const workers = unwrapped.data;
  const pendingWorkers = filterByStatus(workers, status);
  const serverPag = extractPaginationMeta(result) || {};
  const hasServerTotals = serverPag.total != null || serverPag.totalPages != null || serverPag.total_pages != null || serverPag.hasNext != null || serverPag.has_next != null;
  const hasNext = hasServerTotals ? unwrapped.pagination.hasNext : workers.length === limit;
  return {
    data: pendingWorkers,
    pagination: {
      ...unwrapped.pagination,
      total: serverPag.total != null ? unwrapped.pagination.total : null,
      totalPages: hasServerTotals ? unwrapped.pagination.totalPages : (hasNext ? page + 1 : page),
      hasNext,
      hasPrev: unwrapped.pagination.hasPrev,
      // Rows on this page after client-side status filtering (may be fewer than limit).
      filteredCount: pendingWorkers.length,
      pageCount: workers.length,
    },
  };
};

export const fetchPendingAdd = (page = 1, limit = 100) =>
  fetchPendingWorkers("PENDING_ADD", page, limit);

export const fetchPendingRemove = (page = 1, limit = 100) =>
  fetchPendingWorkers("PENDING_DELETE", page, limit);


/** Collect the active pending inbox for export, filtering after the page walk. */
export async function fetchAllPending(status) {
  const rows = await fetchAllPages(({ page, limit }) => requestPendingWorkers(status, page, limit));
  return filterByStatus(rows, status);
}


// ========== Phase 7 - New Worker Functions ==========

/**
 * Fetches inactive workers (attendance below threshold).
 * Phase 7 spec: GET /api/analytics/inactive-workers?threshold&departmentRoute&teamName
 * @param {string} [department] - Department name, team name, or "All"
 * @param {number} [threshold=60] - Attendance percentage threshold (workers below this are inactive)
 * @returns {Promise<Object|null>} { count, threshold, inactiveWorkers } or null on error
 */
export const fetchInactiveWorkers = async (department, threshold = 60) => {
  const { departmentRoute, teamName } = resolveDepartmentParams(department || "All");
  const params = { threshold };
  if (departmentRoute) params.departmentRoute = departmentRoute;
  if (teamName) params.teamName = teamName;
  const response = await apiRequest("GET", "/api/analytics/inactive-workers", params);

  if (!response || response.error) {
    throw new Error(response?.error || "Failed to fetch inactive workers");
  }

  const data = response.data ?? response;
  if (Array.isArray(data)) {
    return { count: data.length, threshold, inactiveWorkers: data };
  }
  return data;
};

/**
 * Fetches top/bottom performers (attendance leaderboard).
 * Phase 7 spec: GET /api/analytics/attendance-leaderboard?departmentRoute&teamName&limit&startDate&endDate
 * @param {string} [department] - Department name, team name, or "All"
 * @param {string} [startDate] - ISO date string for range start
 * @param {string} [endDate] - ISO date string for range end
 * @param {number} [limit=3] - Number of performers per section
 * @returns {Promise<Object|null>} { topPerformers: [], bottomPerformers: [] } or null on error
 */
export const fetchTopPerformers = async (department, startDate, endDate, limit = 3) => {
  const empty = { topPerformers: [], bottomPerformers: [] };
  try {
    const { departmentRoute, teamName } = resolveDepartmentParams(department || "All");
    const params = { limit };
    if (departmentRoute) params.departmentRoute = departmentRoute;
    if (teamName) params.teamName = teamName;
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
    const response = await apiRequest("GET", "/api/analytics/attendance-leaderboard", params);

    if (!response || response.error) {
      return empty;
    }

    const data = response.data ?? response;
    if (data.topPerformers !== undefined) return data;
    if (data.top !== undefined) {
      return { topPerformers: data.top, bottomPerformers: data.bottom ?? [] };
    }
    return data;
  } catch (error) {
    return empty;
  }
};

// ========== End Phase 7 - New Worker Functions ==========

async function requestAllWorkerPages(endpoint, baseParams, { signal, first } = {}) {
  return fetchAllPages(async ({ page, limit }) => {
    const response = await apiRequest("GET", endpoint, { ...baseParams, page, limit }, signal ? { signal } : undefined);
    if (!response || response.error) throw new Error(response?.error || "Failed to fetch workers");
    return response;
  }, { signal, first });
}

async function requestSuperAdminWorkers({ page = 1, limit = DEFAULT_PAGE_LIMIT, search = "", team, department, status, sortBy = "id" } = {}) {
  const params = { page, limit, sortBy };
  if (search && search.trim()) params.search = search.trim();
  if (team && team !== "All") params.team = team;
  if (department && department !== "All") params.department = department;
  if (status) params.status = status;
  const result = await apiRequest("GET", "/api/super/admin/workers", params);
  if (!result || result.error) throw new Error(result?.error || "Failed to fetch workers");
  return result;
}

const isSet = (value) => Boolean(value) && value !== "All";

/**
 * One page of super-admin workers. The server ORs team and department, so when
 * both are selected the intersection is collected in full and paged here;
 * filtering a single server page would yield short pages and wrong totals.
 */
export async function listSuperAdminWorkers({ page = 1, limit = DEFAULT_PAGE_LIMIT, ...options } = {}) {
  if (isSet(options.team) && isSet(options.department)) {
    const rows = await fetchAllSuperAdminWorkers(options);
    return paginateSearchResults(rows, page, limit);
  }
  const cleanedSearch = normalizeSearchQuery(options.search);
  if (!cleanedSearch) {
    const result = await requestSuperAdminWorkers({ ...options, page, limit });
    return unwrapPaginated(result, { page, limit });
  }

  return executeSmartPaginatedSearch({
    query: cleanedSearch,
    page,
    limit,
    fetchPageByTerm: async (term, paging) => {
      const result = await requestSuperAdminWorkers({ ...options, search: term, ...paging });
      return unwrapPaginated(result, paging);
    },
    fetchAllByTerm: (term) =>
      fetchAllPages(
        ({ page: p, limit: l }) => requestSuperAdminWorkers({ ...options, search: term, page: p, limit: l }),
        { pageSize: FETCH_ALL_PAGE_LIMIT }
      ),
  });
}

/** Fetch the complete super-admin directory using the same filters as its pages. */
export async function fetchAllSuperAdminWorkers(options = {}) {
  const cleanedSearch = normalizeSearchQuery(options.search);
  const fetchPages = (term) =>
    fetchAllPages(
      ({ page, limit }) => requestSuperAdminWorkers({ ...options, search: term, page, limit }),
      { pageSize: FETCH_ALL_PAGE_LIMIT }
    );

  // Filter after collection so an OR-filtered server page with no intersection
  // matches cannot hide matching workers on a later page.
  const rows = cleanedSearch
    ? await executeSmartSearch({ query: cleanedSearch, fetchByTerm: fetchPages })
    : await fetchPages("");
  return filterWorkersByPlacement(rows, options);
}
