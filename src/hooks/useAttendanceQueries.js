import { useQuery } from "@tanstack/react-query";
import {
  DEFAULT_ATTENDANCE_OPTIONS,
  fetchAdminAttendance,
  fetchAttendance,
  fetchAttendanceOptions,
} from "../services/attendance";
import { fetchHistoryOptions } from "../services/history";
import { queryKeys } from "../queries/queryKeys";

/**
 * Attendance summary rows for a date (or date range), cached with React
 * Query. Admin routes read /api/attendance/admin, everyone else
 * /api/attendance. The Dashboard, summary and history pages share this key,
 * so moving between them reuses what was already loaded; saving attendance
 * refreshes it (see invalidateAttendanceQueries).
 */
export function useAttendanceQuery({
  isAdminMember,
  activeGroup,
  isChurchAdmin,
  date = null,
  startDate = null,
  endDate = null,
  permissions,
  enabled = true,
  placeholderData,
}) {
  const permissionsKey = (permissions || []).join(",");
  return useQuery({
    queryKey: [
      "dashboardAttendance",
      isAdminMember ? "admin" : "user",
      activeGroup,
      isChurchAdmin,
      date,
      permissionsKey,
      startDate,
      endDate,
    ],
    queryFn: () =>
      isAdminMember
        ? fetchAdminAttendance(activeGroup, isChurchAdmin, date, startDate, endDate, permissions)
        : fetchAttendance(date, startDate, endDate, permissions),
    enabled,
    placeholderData,
  });
}

// Dates that have attendance (GET /api/uniquedates). A new date appears at
// most weekly, so the list is kept for 30 minutes.
const historyDatesQuery = {
  queryKey: ["historyOptions"],
  queryFn: fetchHistoryOptions,
  staleTime: 30 * 60 * 1000,
};

/** Attendance dates as select options. */
export function useHistoryOptions() {
  return useQuery({
    ...historyDatesQuery,
    select: (dates) => (Array.isArray(dates) ? dates : []).map((item) => ({ label: item, value: item })),
  });
}

/**
 * Attendance statuses and absent-reason options from GET /api/hub/attendance/options.
 * Uses DEFAULT_ATTENDANCE_OPTIONS as placeholderData so selects render immediately
 * and remain usable if the options endpoint is temporarily unavailable.
 */
export function useAttendanceOptions() {
  return useQuery({
    queryKey: queryKeys.attendanceOptions(),
    queryFn: ({ signal }) => fetchAttendanceOptions({ signal }),
    staleTime: 60 * 60 * 1000,
    placeholderData: DEFAULT_ATTENDANCE_OPTIONS,
  });
}
