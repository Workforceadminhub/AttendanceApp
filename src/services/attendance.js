import { fetchAllPages, hasPaginationMeta, unwrapPaginated, extractPaginationMeta, FETCH_ALL_PAGE_LIMIT } from "../utils/pagination.js";
import { ulid } from "ulid";
import apiRequest from "../utils/apiClient";
import { getNextSunday } from "../utils/getDate";
import { isSameDepartment } from "../utils/routeObject";


async function requestAttendancePages(endpoint, params, history = false) {
  const request = async (paging = {}) => {
    const response = await apiRequest("GET", endpoint, { ...params, ...paging });
    if (!response || response.error) throw new Error(response?.error || "Failed to fetch attendance");
    return response;
  };
  const first = await request();
  const objectData = first.data && !Array.isArray(first.data) && typeof first.data === "object" ? first.data : null;
  const arrayKey = objectData && ['data', 'departments', 'items', 'history'].find(key => Array.isArray(objectData[key]));
  const asPage = response => {
    const unwrapped = unwrapPaginated(response);
    return arrayKey ? { ...unwrapped, data: response.data?.[arrayKey] || [] } : unwrapped;
  };
  if (!hasPaginationMeta(first)) {
    if (!history) return Array.isArray(first) ? first : first.data;
    return arrayKey ? objectData[arrayKey] : unwrapPaginated(first).data;
  }
  const meta = extractPaginationMeta(first);
  const rows = await fetchAllPages(async paging => asPage(await request(paging)), {
    first: asPage(first),
    pageSize: meta.limit ?? meta.per_page ?? FETCH_ALL_PAGE_LIMIT,
  });
  return objectData && arrayKey && !history ? { ...objectData, [arrayKey]: rows } : rows;
}

/** React Query keys whose data changes when attendance is saved. */
const ATTENDANCE_QUERY_KEYS = [
  ["dashboardAttendance"],
  ["sundayAttendance"],
  ["departmentRosterBySunday"],
  ["attendanceHistory"],
  ["attendanceHistoryTable"],
  ["unmarkedWorkers"],
  ["attendanceExport"],
  ["attendanceTable"],
  ["attendanceSummary"],
  // A save for a new Sunday adds a date to the history pickers.
  ["historyOptions"],
];

// Dropped when not on screen, but not refetched while on screen: the
// attendance page writes saved statuses into it instead of re-downloading
// every worker in scope after each save.
const INACTIVE_ONLY_QUERY_KEYS = [["attendanceSummaryRows"]];

/**
 * Call after a successful save. Queries on screen refetch now; cached ones
 * for other pages are dropped so those pages load fresh next time. (With
 * refetchOnMount off app-wide, a merely invalidated inactive query would
 * still show the pre-save numbers when its page mounts.)
 */
export function invalidateAttendanceQueries(queryClient) {
  for (const queryKey of ATTENDANCE_QUERY_KEYS) {
    queryClient.invalidateQueries({ queryKey, type: "active" });
    queryClient.removeQueries({ queryKey, type: "inactive" });
  }
  for (const queryKey of INACTIVE_ONLY_QUERY_KEYS) {
    queryClient.removeQueries({ queryKey, type: "inactive" });
  }
}

/**
 * Total, present, absent and unmarked counts for an admin scope on one
 * Sunday, in one request instead of downloading every worker in scope.
 * @returns {Promise<{total: number, present: number, absent: number, unmarked: number}>}
 */
export const fetchAttendanceSummary = async (team, activeGroup, activeDate, { signal } = {}) => {
  const response = await apiRequest(
    "GET",
    "/api/admin/attendance/summary",
    { team, activeGroup, activeDate },
    signal ? { signal } : undefined
  );
  if (!response || response.error || !response.data) {
    throw new Error(response?.error || "Failed to fetch attendance summary");
  }
  return response.data;
};

export const DEFAULT_ATTENDANCE_STATUSES = [
  "Present",
  "Absent",
  "Online",
];

export const DEFAULT_ABSENT_REASONS = [
  "Work",
  "School/Exams",
  "Family Engagement",
  "Health Reasons",
  "Traveling for a season",
  "Maternity Leave",
  "Bereavement",
  "Serving on church assignment elsewhere",
  "Travelled",
  "Transport",
  "Watched online",
  "Fatigue",
  "Worked late",
  "Went to another church",
  "Went to another campus",
  "Financial reasons",
  "Distance",
  "Could not be reached",
  "No particular reason",
  "No longer serving",
  "Left church",
  "Relocated",
];

function normalizeOptionList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const options = [];
  for (const item of list) {
    if (item == null) continue;
    let label = "";
    let value = "";
    if (typeof item === "string" || typeof item === "number") {
      label = String(item).trim();
      value = label;
    } else if (typeof item === "object") {
      label = String(
        item.label ?? item.name ?? item.title ?? item.value ?? ""
      ).trim();
      value = String(
        item.value ?? item.label ?? item.name ?? item.title ?? ""
      ).trim();
    }
    if (!label || !value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({ value, label });
  }
  return options;
}

export const DEFAULT_ATTENDANCE_OPTIONS = {
  statuses: normalizeOptionList(DEFAULT_ATTENDANCE_STATUSES),
  reasons: normalizeOptionList(DEFAULT_ABSENT_REASONS),
};

export function normalizeAttendanceOptions(raw) {
  const payload =
    raw?.data && !Array.isArray(raw.data) && typeof raw.data === "object"
      ? raw.data
      : raw && typeof raw === "object"
        ? raw
        : {};

  const rawStatuses =
    payload.statuses ??
    payload.status ??
    payload.attendanceStatuses ??
    payload.attendance_statuses;

  const rawReasons =
    payload.reasons ??
    payload.absentReasons ??
    payload.absent_reasons ??
    payload.reasonForAbsent ??
    payload.reason_for_absent ??
    payload.absent_reason;

  const statuses = normalizeOptionList(rawStatuses);
  const reasons = normalizeOptionList(rawReasons);

  return {
    statuses: statuses.length > 0 ? statuses : DEFAULT_ATTENDANCE_OPTIONS.statuses,
    reasons: reasons.length > 0 ? reasons : DEFAULT_ATTENDANCE_OPTIONS.reasons,
  };
}

export const isAbsentStatus = (status) =>
  String(status || "").trim().toLowerCase() === "absent";

/**
 * Fetches attendance status and absent-reason options from
 * GET /api/hub/attendance/options, falling back to the standard lists if any
 * key is missing.
 */
export const fetchAttendanceOptions = async ({ signal } = {}) => {
  const response = await apiRequest(
    "GET",
    "/api/hub/attendance/options",
    undefined,
    signal ? { signal } : undefined
  );
  if (!response || response.error) {
    throw new Error(response?.error || "Failed to fetch attendance options");
  }
  return normalizeAttendanceOptions(response);
};

// const table = "attendance2";
export const addAttendance = async (attendance) => {
  try {
    const mappedAttendance = attendance.map((entry) => {
      const { reason, ...rest } = entry;
      const trimmedReason = typeof reason === "string" ? reason.trim() : "";
      const record = { ...rest, id: ulid() };
      if (isAbsentStatus(record.attendance) && trimmedReason) {
        record.reason = trimmedReason;
      }
      return record;
    });
    const response = await apiRequest("POST", "/api/attendance/add", {
      attendance: mappedAttendance,
    });

    if (!response || response.error) {
      throw new Error(response?.error || "Failed to add attendance");
    }

    return response.data;
  } catch (error) {
    throw error instanceof Error ? error : new Error("Failed to add attendance");
  }
};

export const fetchAdminAttendance = async (
  activeGroup,
  isChurchAdmin,
  activeDate,
  startDate,
  endDate,
  _permissions = []
) => {
  const dateForAttendance = activeDate || getNextSunday();
  const params = {
    activeGroup,
    activeDate: dateForAttendance,
    isChurchAdmin,
  };
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;

  // Errors propagate: returning null here made React Query cache a failed
  // request (e.g. a 503) as empty data and never retry it.
  return requestAttendancePages("/api/attendance/admin", params);
};

export const fetchAttendance = async (activeDate, startDate, endDate, _permissions = []) => {
  const dateForAttendance = activeDate || getNextSunday();

  const params = { activeDate: dateForAttendance };
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;

  // Errors propagate so callers and React Query see a failure, not "no data".
  return requestAttendancePages("/api/attendance", params);
};

export function calculateTotals(data) {
  // Debug: Log attendance data
  
  const totals = data?.reduce(
    (acc, item) => {
      acc.present += item.present;
      acc.absent += item.absent;
      acc.total += item.total;
      return acc;
    },
    { present: 0, absent: 0, total: 0 }
  );

  // Debug: Log calculated totals

  // Calculate the overall percentage
  const overallPercentage =
    !totals || !totals.total
      ? "0%"
      : ((totals.present / totals.total) * 100).toFixed(2) + "%";

  return [
    { name: "Total strength", stat: totals?.total },
    { name: "Total present", stat: totals?.present },
    { name: "Total absent", stat: totals?.absent },
    { name: "Total percentage", stat: overallPercentage },
  ];
}
// ========== Phase 7 - Date Range Functions ==========

/**
 * Fetches attendance leaderboard data within the access token scope via the
 * GET /api/attendance/trends endpoint.
 *
 * @param {string[]} _permissions - Ignored legacy argument; authorization uses the access token
 * @param {string} startDate - ISO date string for range start
 * @param {string} endDate - ISO date string for range end
 * @param {number} [limit=5] - Number of performers per section
 * @returns {Promise<{topPerformers: Array, bottomPerformers: Array}>}
 */
export const fetchAttendanceLeaderboard = async (_permissions, startDate, endDate, limit = 5, department) => {
  const empty = { topPerformers: [], bottomPerformers: [] };
  const params = {};
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;
  if (limit) params.limit = limit;

  const response = await apiRequest("GET", "/api/attendance/trends", params);

  if (!response || response.error) {
    throw new Error(response?.error || "Failed to fetch attendance leaderboard");
  }

  const raw = response.data ?? response;

  // Handle { topPerformers, bottomPerformers } or { top, bottom } shapes directly
  if (raw?.topPerformers || raw?.top) {
    const inScope = (rows) => (rows || []).filter((worker) => !department || isSameDepartment(worker.department, department)).slice(0, limit);
    return { topPerformers: inScope(raw.topPerformers ?? raw.top), bottomPerformers: inScope(raw.bottomPerformers ?? raw.bottom) };
  }

  // Transform backend shape: { "Dept Name": { topPresent: [...], topAbsent: [...] } }
  // into { topPerformers: [...], bottomPerformers: [...] }
  const deptKeys = Object.keys(raw).filter(
    (k) => (!department || isSameDepartment(k, department)) && (raw[k]?.topPresent || raw[k]?.topAbsent)
  );
  if (deptKeys.length > 0) {
    // Count Sundays in the date range for attendance-rate calculation
    const totalSundays = countSundaysInRange(startDate, endDate);

    const mapWorker = (w, dept, isPresent) => {
      const parts = (w.name || "").trim().split(/\s+/);
      const firstname = parts[0] || "";
      const lastname = parts.slice(1).join(" ") || "";
      const rate =
        totalSundays > 0
          ? isPresent
            ? ((w.count / totalSundays) * 100).toFixed(0) + "%"
            : (((totalSundays - w.count) / totalSundays) * 100).toFixed(0) + "%"
          : "0%";
      return {
        id: w.workerid,
        firstname,
        lastname,
        department: dept,
        attendanceRate: rate,
        trend: w.count,
      };
    };

    let allTop = [];
    let allBottom = [];
    for (const dept of deptKeys) {
      const d = raw[dept];
      if (d.topPresent) allTop.push(...d.topPresent.map((w) => mapWorker(w, dept, true)));
      if (d.topAbsent) allBottom.push(...d.topAbsent.map((w) => mapWorker(w, dept, false)));
    }

    // Sort by rate descending for top, ascending for bottom, then trim to limit
    allTop.sort((a, b) => parseFloat(b.attendanceRate) - parseFloat(a.attendanceRate));
    allBottom.sort((a, b) => parseFloat(a.attendanceRate) - parseFloat(b.attendanceRate));

    return {
      topPerformers: allTop.slice(0, limit),
      bottomPerformers: allBottom.slice(0, limit),
    };
  }

  return empty;
};

/**
 * Count Sundays between two dates in "Sunday - d/m/y" or ISO "yyyy-MM-dd" format.
 */
function countSundaysInRange(startStr, endStr) {
  const parse = (s) => {
    if (!s) return null;
    // "Sunday - d/m/y" format
    const m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    // ISO "yyyy-MM-dd"
    return new Date(s);
  };
  const start = parse(startStr);
  const end = parse(endStr);
  if (!start || !end || isNaN(start) || isNaN(end)) return 0;
  let count = 0;
  const d = new Date(start);
  while (d <= end) {
    if (d.getDay() === 0) count++;
    d.setDate(d.getDate() + 1);
  }
  return count;
}

/**
 * Fetches attendance history records within the access token scope.
 * @param {string[]} _permissions - Ignored legacy argument; authorization uses the access token
 * @param {string} [fromDate] - Start date filter (ISO yyyy-MM-dd)
 * @param {string} [toDate] - End date filter (ISO yyyy-MM-dd)
 * @returns {Promise<Array>} Array of history records
 */
export const fetchAttendanceHistory = async (_permissions, fromDate, toDate) => {
  const params = {};
  if (fromDate) params.fromDate = fromDate;
  if (toDate) params.toDate = toDate;

  // Errors propagate (used by useQuery), so a failure is retried instead of
  // being cached as an empty history.
  return requestAttendancePages("/api/attendance/history", params, true);
};

// ========== End Phase 7 - Date Range Functions ==========
// merge
