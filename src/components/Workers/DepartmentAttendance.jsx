import { useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getDepartmentByUser } from "../../utils/getDepartment";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
 fetchAdminWorkers,
 fetchAdminWorkersPage,
 fetchWorkers,
 removeWorker,
} from "../../services/workers";
import {
 DEFAULT_ATTENDANCE_OPTIONS,
 addAttendance,
 fetchAttendanceSummary,
 invalidateAttendanceQueries,
 isAbsentStatus,
} from "../../services/attendance";
import { useAttendanceOptions } from "../../hooks/useAttendanceQueries";
import { CorrectionDialog, RecordDetail, useAttendanceRecords } from "./useAttendanceRecords";
import { applyPendingPicks } from "../../utils/attendanceSummary";
import { FETCH_ALL_PAGE_LIMIT } from "../../utils/pagination";
import { toast } from "react-toastify";
import { getMonthSundaysThrough, getNextSunday, getSundayDisplayDate } from "../../utils/getDate";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import ReactSelectDropdown from "../ReactSelect";
// import TableLoadingState from "../TableLoadingState";
import Layout from "../Layout";
import { switchOffAttendance } from "../../utils/switchOffAttendance";
import { filterPermissionsByTeam, formatDepartmentDisplayName, isSameDepartment } from "../../utils/routeObject";
import { useAdminSelectOptions } from "../../contexts/DepartmentsContext";
import { checkAdminStatus } from "../../utils/checkAdminStatus";
import { getUserRole, filterTeamFromPermissions } from "../../utils/getUserRole";
import { fetchDepartments } from "../../services/departments";
import { DEBOUNCE_INTERVAL } from "../../utils/constants";
import { ADMIN_ENUMS } from "../../utils/enums";
import debounce from "lodash/debounce";
import ViewHistoryButton from "../ViewHistoryButton";
import { TrashIcon, ArrowUpIcon, ArrowDownIcon } from "@heroicons/react/24/outline";
import Modal from "../Modal";
import { getUser } from "../../utils/getUser";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { expandPermissions } from "../../utils/expandPermissions";
import LoadingState from "../LoadingState";
import { downloadAttendanceWorkbook } from "../../services/exportAttendance";
import { saveAs } from "file-saver";
import { format } from "date-fns";

/** Convert "Sunday - d/m/y" → Date object */
function sundayStringToDate(dateStr) {
 if (!dateStr || !/^Sunday - \d{1,2}\/\d{1,2}\/\d{4}$/.test(dateStr)) return null;
 const parts = dateStr.split(" - ")[1].split("/");
 const day = parseInt(parts[0], 10);
 const month = parseInt(parts[1], 10);
 const year = parseInt(parts[2], 10);
 return new Date(year, month - 1, day);
}

/** Convert Date object → "Sunday - d/m/yyyy" string the backend expects */
function dateToSundayString(date) {
 if (!date) return "";
 const day = date.getDate();
 const month = date.getMonth() + 1;
 const year = date.getFullYear();
 return `Sunday - ${day}/${month}/${year}`;
}

/** Only allow Sundays in the date picker */
function isSunday(date) {
 return date.getDay() === 0;
}

function updateOrAddWorker(array, newWorker) {
 // Find the index of an object with the same workerid
 const index = array.findIndex(
 (worker) => worker.workerid === newWorker.workerid
 );

 if (index !== -1) {
 // If a match is found, replace the old object with the new one
 return array.map((worker, i) => (i === index ? newWorker : worker));
 }
 // If no match is found, add the new object to a new array
 return [...array, newWorker];
}

// Separate component for the attendance status + conditional absent reason dropdowns.
// Memoized (with stable callbacks) so marking one worker re-renders
// that row's selects only, not all 100 on the page.
const AttendanceDropdown = memo(function AttendanceDropdown({
 person,
 pendingEntry,
 disabled,
 attendanceIsClosed,
 updateAttendance,
 updateAbsentReason,
 statusOptions,
 reasonOptions,
 reasonMissing,
 className,
}) {
 const isLocked = Boolean(disabled || person.attendance || attendanceIsClosed);
 const currentStatus = pendingEntry?.attendance ?? person?.attendance ?? "";
 const currentReason = pendingEntry
 ? pendingEntry.reason ?? ""
 : person?.reason ?? "";
 const showReason = isAbsentStatus(currentStatus);

 const statusValue = currentStatus
 ? statusOptions.find(
 (opt) => opt.label.toLowerCase() === currentStatus.toLowerCase()
 ) || { value: currentStatus, label: currentStatus }
 : null;

 const reasonValue = currentReason
 ? reasonOptions.find(
 (opt) => opt.label.toLowerCase() === currentReason.toLowerCase()
 ) || { value: currentReason, label: currentReason }
 : null;

 const errorId = `absent-reason-error-${person.id}`;
 const isReasonInvalid = !isLocked && Boolean(reasonMissing);

 return (
 <div className={`flex flex-col gap-2 ${className || ""}`}>
 <ReactSelectDropdown
 title="Mark attendance"
 disabled={isLocked}
 value={statusValue}
 onChange={(selected) => updateAttendance(selected, person)}
 options={statusOptions}
 className={className}
 />
 {showReason && (
 <div>
 <ReactSelectDropdown
 title="Reason for absent"
 placeholder="Search reason..."
 disabled={isLocked}
 value={reasonValue}
 onChange={(selected) => updateAbsentReason(selected, person)}
 options={reasonOptions}
 invalid={isReasonInvalid}
 colorCoded={false}
 isSearchable
 ariaDescribedBy={isReasonInvalid ? errorId : undefined}
 className={className}
 />
 {isReasonInvalid && (
 <p id={errorId} className="mt-1 text-xs text-brick whitespace-normal">
 Please select a reason for absence.
 </p>
 )}
 </div>
 )}
 </div>
 );
});

// Same size as the summary's full walk, so the two can share page 1.
const PAGE_SIZE = FETCH_ALL_PAGE_LIMIT;

function sortWorkersById(workers) {
 if (!Array.isArray(workers)) return [];
 return [...workers].sort((a, b) => {
 const idA = (a?.workerid ?? a?.workerId ?? a?.id ?? "").toString();
 const idB = (b?.workerid ?? b?.workerId ?? b?.id ?? "").toString();
 return idA.localeCompare(idB, undefined, { numeric: true, sensitivity: "base" });
 });
}

export default function DepartmentAttendance() {
 const location = useLocation();
 // const team = getDepartment(location.pathname);
 const [attendance, setAttendance] = useState([]);
 // Set while a delete request is in flight.
 const [isRemoving, setIsRemoving] = useState(false);
 const [attendanceLoading, setAttendanceLoading] = useState(false);
 const queryClient = useQueryClient();
 const dateForAttendance = getNextSunday();
 const [activeGroup, setActiveGroup] = useState("All");
 const team = getDepartmentByUser(location.pathname);
 const { isChurchAdmin, isSuperAdmin, isTeamAdmin, isSubTeamAdmin, isHOD, assignedDepartments } = getUserRole();
 const canViewUnfilledDepartments =
 isChurchAdmin || isSuperAdmin || isTeamAdmin || isSubTeamAdmin;
 const assignedDepartmentsKey = JSON.stringify(
 (assignedDepartments ?? []).map((r) => String(r || "")).sort()
 );
 const isAdminMember = checkAdminStatus(location.pathname);
 const authUser = useMemo(() => getUser(), []);
 const optionsAdmin = useAdminSelectOptions(isChurchAdmin, team, authUser);
 const [attendanceIsClosed, setAttendanceIsClosed] = useState(false);
 const [modalOpen, setModalOpen] = useState(false);
 const [workerId, setWorkerId] = useState(0);
 const [activeDelete] = useState(false);
 const [selectedDepartmentFilter, setSelectedDepartmentFilter] = useState("All");
 const [deleteData, setDeleteData] = useState({
 nameofrequester: "",
 reasonfordelete: "",
 roleofrequester: "",
 });
 const [apiDepartments, setApiDepartments] = useState([]);
 // Sub-team admins fetch per department, so their table waits for this list
 // instead of first loading the parent department and then fetching again.
 const [apiDepartmentsLoaded, setApiDepartmentsLoaded] = useState(false);
 const [sortConfig, setSortConfig] = useState({
 key: null,
 direction: "asc", // 'asc' or 'desc'
 });
 const [currentPage, setCurrentPage] = useState(1);

 // ── History mode: date picker ─────────────────────────────────────
 // Max selectable date = the current/next Sunday; min = first Sunday of 2026
 const maxSundayDate = useMemo(() => sundayStringToDate(dateForAttendance), [dateForAttendance]);
 const minSundayDate = useMemo(() => {
 // First Sunday of 2026
 const jan1 = new Date(2026, 0, 1);
 const offset = jan1.getDay() === 0 ? 0 : 7 - jan1.getDay();
 return new Date(2026, 0, 1 + offset);
 }, []);

 // Track picked date as a Date object; default = current/live Sunday
 const [selectedDate, setSelectedDate] = useState(() => sundayStringToDate(dateForAttendance));

 // Derive the "Sunday - d/m/y" string the API needs
 const selectedSunday = useMemo(
 () => (selectedDate ? dateToSundayString(selectedDate) : dateForAttendance),
 [selectedDate, dateForAttendance]
 );

 // When the selected Sunday differs from the live date, we're in "history mode"
 const isHistoryMode = selectedSunday !== dateForAttendance;

 // Campus-wide admin export (Super Admin & Church Admin): the selected month's
 // Sundays up to the selected one, as a workbook with one column per Sunday.
 const canExportWorkbook =
 (isSuperAdmin && team?.department === "Super Admin") ||
 (isChurchAdmin &&
 (location.pathname === "/attendance" ||
 location.pathname === "/attendance/" ||
 team?.department === ADMIN_ENUMS.ADMIN_DEPARTMENT));
 const [isExporting, setIsExporting] = useState(false);
 const exportSundays = useMemo(
 () => getMonthSundaysThrough(selectedDate ?? sundayStringToDate(dateForAttendance)),
 [selectedDate, dateForAttendance]
 );
 const exportRange =
 exportSundays.length > 1
 ? `${format(exportSundays[0], "d")} - ${format(exportSundays[exportSundays.length - 1], "d MMM")}`
 : exportSundays.length === 1
 ? format(exportSundays[0], "d MMM")
 : "";

 const exportWorkbook = async () => {
 const dates = exportSundays.map((d) => format(d, "yyyy-MM-dd"));
 setIsExporting(true);
 try {
 const blob = await downloadAttendanceWorkbook(dates);
 if (blob) {
 const range = dates.length > 1 ? `${dates[0]}-to-${dates[dates.length - 1]}` : dates[0];
 saveAs(blob, `workers-attendance-${range}.xlsx`);
 }
 } catch (error) {
 toast.error(`Error exporting attendance: ${error.message}`);
 } finally {
 setIsExporting(false);
 }
 };

 // Tailwind's sm breakpoint: which of the two row layouts to mount.
 const isDesktop = useMediaQuery("(min-width: 640px)");

 const permissions = useMemo(() => expandPermissions(authUser), [authUser]);
 const permissionsKey = permissions.join(",");
 // Admin routes filter by team on the server; a team pick scopes permissions.
 const adminScope = useMemo(() => {
 const basePermissions = filterTeamFromPermissions(permissions, authUser?.team);
 const isTeamFilter =
 (isChurchAdmin || isSuperAdmin) && activeGroup && activeGroup !== "All";
 let permissionsForApi = basePermissions;
 if (isTeamFilter) {
 const teamScoped = filterPermissionsByTeam(basePermissions, activeGroup);
 if (Array.isArray(teamScoped) && teamScoped.length > 0) permissionsForApi = teamScoped;
 }
 return {
 // The API filters on `team`; the scoped permissions list is ignored for admins.
 apiTeam: isTeamFilter ? activeGroup : team.team,
 apiActiveGroup: isTeamFilter ? "All" : activeGroup,
 permissionsForApi,
 };
 }, [permissions, authUser, isChurchAdmin, isSuperAdmin, activeGroup, team.team]);

 // Page 1 of the admin scope is needed by both the table and the summary.
 // Going through the query cache lets the second caller join the request
 // already in flight instead of sending its own; staleTime 0 means a later
 // call (after a save, say) still gets fresh rows.
 const fetchAdminFirstPage = () =>
 queryClient.fetchQuery({
 queryKey: [
 "attendanceTable",
 "adminFirstPage",
 adminScope.apiTeam,
 adminScope.apiActiveGroup,
 selectedSunday,
 adminScope.permissionsForApi.join(","),
 ],
 queryFn: () =>
 fetchAdminWorkersPage(
 adminScope.apiTeam,
 adminScope.apiActiveGroup,
 selectedSunday,
 adminScope.permissionsForApi,
 { page: 1, limit: PAGE_SIZE }
 ),
 staleTime: 0,
 });

 // The table: one server page for admin routes, the whole department
 // otherwise. Cached per filter, date and page, so revisiting is instant;
 // saving attendance refreshes it.
 const subTeamDepartmentNames = isSubTeamAdmin ? apiDepartments.map((d) => d.name).join("|") : "";
 const {
 data: tableData,
 isLoading: isTableFirstLoad,
 isPlaceholderData,
 error: tableError,
 refetch: refetchTable,
 } = useQuery({
 queryKey: isAdminMember
 ? [
 "attendanceTable",
 "admin",
 adminScope.apiTeam,
 adminScope.apiActiveGroup,
 selectedSunday,
 currentPage,
 adminScope.permissionsForApi.join(","),
 ]
 : [
 "attendanceTable",
 "user",
 team.department,
 isSubTeamAdmin ? selectedDepartmentFilter : null,
 subTeamDepartmentNames,
 selectedSunday,
 permissionsKey,
 ],
 queryFn: async ({ signal }) => {
 if (isAdminMember) {
 const { data: rows, pagination } =
 currentPage === 1
 ? await fetchAdminFirstPage()
 : await fetchAdminWorkersPage(
 adminScope.apiTeam,
 adminScope.apiActiveGroup,
 selectedSunday,
 adminScope.permissionsForApi,
 { page: currentPage, limit: PAGE_SIZE, signal }
 );
 return {
 rows: sortWorkersById(rows),
 pagination: { total: pagination.total, totalPages: pagination.totalPages },
 };
 }
 if (isSubTeamAdmin && selectedDepartmentFilter !== "All") {
 return { rows: sortWorkersById(await fetchWorkers(selectedDepartmentFilter, selectedSunday, permissions, "")) };
 }
 if (isSubTeamAdmin && apiDepartments.length > 0) {
 const results = await Promise.all(
 apiDepartments.map((d) => fetchWorkers(d.name, selectedSunday, permissions, ""))
 );
 return { rows: sortWorkersById(results.flat()) };
 }
 return { rows: sortWorkersById(await fetchWorkers(team.department, selectedSunday, permissions, "")) };
 },
 enabled: isAdminMember || !isSubTeamAdmin || apiDepartmentsLoaded,
 // Keep the previous pagination while the next page loads; the table still
 // shows its loading state until the new rows arrive.
 placeholderData: (prev) => prev,
 });
 const data = useMemo(() => tableData?.rows ?? [], [tableData]);
 const serverPagination = tableData?.pagination ?? { total: 0, totalPages: 1 };
 const isLoading =
 isTableFirstLoad || isPlaceholderData || isRemoving || (!tableData && !tableError);

 useEffect(() => {
 if (tableError) toast.error(`Error loading attendance: ${tableError.message}`);
 }, [tableError]);

 // Admin summary counts come from one request; unsaved picks are added on
 // top (see attendanceSummary below).
 const summaryScope = [adminScope.apiTeam, adminScope.apiActiveGroup, selectedSunday].join("|");
 const summaryCountsKey = [
 "attendanceSummary",
 adminScope.apiTeam,
 adminScope.apiActiveGroup,
 selectedSunday,
 ];
 const summaryQuery = useQuery({
 queryKey: summaryCountsKey,
 queryFn: ({ signal }) =>
 fetchAttendanceSummary(adminScope.apiTeam, adminScope.apiActiveGroup, selectedSunday, { signal }),
 enabled: isAdminMember,
 });

 // Status each worker had when first picked, and the summary scope they were
 // picked in, so unsaved picks can be added to the server's counts.
 const [pickedFrom, setPickedFrom] = useState(() => new Map());

 // The unmarked-by-department breakdown needs every worker in scope, so it
 // only downloads when asked for, and resets when the scope changes. Not
 // refetched after saves: the saved statuses are written into this cache
 // (see saveAttendance), so re-downloading everyone isn't needed.
 const [breakdownScope, setBreakdownScope] = useState(null);
 const showBreakdown = breakdownScope === summaryScope;
 const breakdownQueryKey = [
 "attendanceSummaryRows",
 adminScope.apiTeam,
 adminScope.apiActiveGroup,
 selectedSunday,
 adminScope.permissionsForApi.join(","),
 ];
 const breakdownQuery = useQuery({
 queryKey: breakdownQueryKey,
 queryFn: async ({ signal }) => {
 const rows = await fetchAdminWorkers(
 adminScope.apiTeam,
 adminScope.apiActiveGroup,
 selectedSunday,
 "",
 adminScope.permissionsForApi,
 { signal, first: await fetchAdminFirstPage() }
 );
 return Array.isArray(rows) ? rows : [];
 },
 enabled: isAdminMember && showBreakdown,
 });
 const breakdownRows = breakdownQuery.data ?? null;

 useEffect(() => {
 if (summaryQuery.error) toast.error(`Error loading summary: ${summaryQuery.error.message}`);
 }, [summaryQuery.error]);

 // Unique departments from response – used for non–sub-team-admin
 const departmentsFromData = useMemo(() => {
 if (!Array.isArray(data)) return [];
 const set = new Set();
 data.forEach((w) => {
 if (w?.department) set.add(w.department);
 });
 return Array.from(set).sort();
 }, [data]);

 // Department options for filter:
 // - Sub-team-admin: derive from user.permissions (static list, not affected by filtered data)
 // - Others: from workers data when there is more than one
 const availableDepartments = useMemo(() => {
 if (!isSubTeamAdmin) {
 return departmentsFromData;
 }
 const raw = Array.isArray(authUser?.permissions) ? authUser.permissions : [];
 const names = raw
 .map((p) => (p ?? "").toString().trim())
 .filter(Boolean);
 return Array.from(new Set(names)).sort();
 }, [isSubTeamAdmin, authUser, departmentsFromData]);

 // Show secondary "All departments" filter ONLY when not on admin-level routes.
 // Team admins (e.g. /attendance/admin/ministry) already have the top-level
 // "All teams/departments" filter and should not see a second filter.
 const showDepartmentFilter = !isAdminMember
 ? isSubTeamAdmin
 ? availableDepartments.length > 0
 : departmentsFromData.length > 1
 : false;

 const filteredData = useMemo(() => {
 if (!Array.isArray(data)) return [];
 if (selectedDepartmentFilter === "All") return data;
 return data.filter((w) => isSameDepartment(w?.department, selectedDepartmentFilter));
 }, [data, selectedDepartmentFilter]);

 const getSortableValue = (person, key) => {
 switch (key) {
 case "id":
 return (
 person.workerid ??
 person.workerId ??
 person.id ??
 ""
 );
 case "name":
 return person.fullname ?? "";
 case "department":
 return person.department ?? "";
 case "birthdate":
 return person.birthdate ?? "";
 default:
 return person[key];
 }
 };

 const sortedData = useMemo(() => {
 const items = Array.isArray(filteredData) ? [...filteredData] : [];

 if (!sortConfig.key) {
 return items;
 }

 return items.sort((a, b) => {
 const aValue = getSortableValue(a, sortConfig.key);
 const bValue = getSortableValue(b, sortConfig.key);

 if (aValue === null || aValue === undefined || aValue === "") return 1;
 if (bValue === null || bValue === undefined || bValue === "") return -1;

 const aNum = Number(aValue);
 const bNum = Number(bValue);
 if (!isNaN(aNum) && !isNaN(bNum)) {
 return sortConfig.direction === "asc" ? aNum - bNum : bNum - aNum;
 }

 const aStr = String(aValue).toLowerCase();
 const bStr = String(bValue).toLowerCase();

 if (aStr < bStr) return sortConfig.direction === "asc" ? -1 : 1;
 if (aStr > bStr) return sortConfig.direction === "asc" ? 1 : -1;
 return 0;
 });
 }, [filteredData, sortConfig]);

 const totalItems = isAdminMember ? serverPagination.total : sortedData.length;
 const totalPages = isAdminMember
 ? Math.max(1, serverPagination.totalPages)
 : Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
 const currentPageSafe = Math.min(currentPage, totalPages);
 const pageStartIndex = (currentPageSafe - 1) * PAGE_SIZE;
 const paginatedData = isAdminMember
 ? sortedData
 : sortedData.slice(pageStartIndex, pageStartIndex + PAGE_SIZE);

 // How each record on this page was marked, and who may correct it: any
 // leader while the Sunday is open, a Super Admin only once it has closed.
 const recordDate = selectedDate ? format(selectedDate, "yyyy-MM-dd") : "";
 const records = useAttendanceRecords({ date: recordDate, workers: paginatedData });
 const [correcting, setCorrecting] = useState(null);
 const canCorrect =
 isHistoryMode || attendanceIsClosed
 ? isSuperAdmin
 : isSuperAdmin || isChurchAdmin || isTeamAdmin || isSubTeamAdmin || isHOD;

 useEffect(() => {
 if (currentPage > totalPages) {
 setCurrentPage(totalPages);
 }
 }, [currentPage, totalPages]);

 // Admin routes only have the current page in `data`; their counts come from
 // the summary endpoint and the department breakdown loads on request.
 const summarySource = isAdminMember ? breakdownRows : filteredData;
 const summaryReady = !isAdminMember || summaryQuery.data != null;
 const needsBreakdown = isAdminMember && !breakdownRows;

 const attendanceSummary = useMemo(() => {
 if (isAdminMember) {
 if (!summaryQuery.data) return { total: 0, present: 0, absent: 0, unfilled: 0 };
 const { total, present, absent, unmarked } = applyPendingPicks(
 summaryQuery.data,
 attendance || [],
 pickedFrom,
 summaryScope
 );
 return { total, present, absent, unfilled: unmarked };
 }

 if (!Array.isArray(summarySource)) {
 return { total: 0, present: 0, absent: 0, unfilled: 0 };
 }

 const overridesById = new Map(
 (attendance || []).map((item) => [item.workerid, item.attendance])
 );

 let present = 0;
 let absent = 0;
 let unfilled = 0;

 const presentLabels = new Set(["Present", "Online"]);

 summarySource.forEach((person) => {
 const overrideStatus = overridesById.get(person.id);
 const rawStatus = overrideStatus || person.attendance || "";
 const status = (rawStatus || "").toString().trim();

 if (!status) {
 unfilled += 1;
 } else if (presentLabels.has(status)) {
 present += 1;
 } else {
 absent += 1;
 }
 });

 const total = present + absent + unfilled;

 return { total, present, absent, unfilled };
 }, [isAdminMember, summaryQuery.data, pickedFrom, summaryScope, summarySource, attendance]);

 const unfilledDepartments = useMemo(() => {
 if (!Array.isArray(summarySource)) return [];

 const overridesById = new Map(
 (attendance || []).map((item) => [item.workerid, item.attendance])
 );

 const counts = new Map();

 summarySource.forEach((person) => {
 const overrideStatus = overridesById.get(person.id);
 const rawStatus = overrideStatus || person.attendance || "";
 const status = (rawStatus || "").toString().trim();

 if (status) {
 return;
 }

 const dept = person.department || team?.department || "Unknown department";
 counts.set(dept, (counts.get(dept) || 0) + 1);
 });

 return Array.from(counts.entries())
 .map(([department, count]) => ({ department, count }))
 .sort((a, b) => {
 if (b.count !== a.count) return b.count - a.count;
 return a.department.localeCompare(b.department);
 });
 }, [summarySource, attendance, team?.department]);

 const { data: attendanceOptions = DEFAULT_ATTENDANCE_OPTIONS } = useAttendanceOptions();
 const statusOptions = attendanceOptions?.statuses ?? DEFAULT_ATTENDANCE_OPTIONS.statuses;
 const reasonOptions = attendanceOptions?.reasons ?? DEFAULT_ATTENDANCE_OPTIONS.reasons;

 const [missingReasonIds, setMissingReasonIds] = useState(() => new Set());

 const pendingByWorkerId = useMemo(
 () => new Map(attendance.map((item) => [item.workerid, item])),
 [attendance]
 );

 const absentWithoutReasonCount = useMemo(
 () =>
 attendance.filter(
 (entry) => isAbsentStatus(entry.attendance) && !String(entry.reason || "").trim()
 ).length,
 [attendance]
 );
 const hasMissingAbsentReason = absentWithoutReasonCount > 0;

 // Show department column for:
 // - Sub-team admins (multiple departments)
 // - Admin-level views (e.g. /attendance/admin/ministry)
 const showDepartmentColumn = isSubTeamAdmin || isAdminMember;

 // Allow church admin to mark attendance, keep other admin roles read-only
 const disableForAdminRole = isAdminMember && !isChurchAdmin;

 useEffect(() => {
 let cancelled = false;
 switchOffAttendance()
 .then((res) => {
 if (!cancelled) setAttendanceIsClosed(res);
 })
 .catch(() => {});
 return () => {
 cancelled = true;
 };
 }, []);

 // Sub-team-admin: fetch departments from API and keep only assigned.
 // `assignedDepartmentsKey` avoids re-running when getUserRole() returns a new array with same contents.
 useEffect(() => {
 if (!isSubTeamAdmin || isAdminMember) return;
 let cancelled = false;
 fetchDepartments()
 .then((list) => {
 if (cancelled || !Array.isArray(list)) return;
 const assigned = (assignedDepartments || []).map((r) =>
 (r || "").replace(/^\//, "").toLowerCase()
 );
 const filtered = list.filter((d) => {
 const route = (d?.route || "").replace(/^\//, "").toLowerCase();
 return assigned.length === 0 || assigned.includes(route);
 });
 setApiDepartments(filtered);
 setApiDepartmentsLoaded(true);
 })
 .catch(() => {
 if (cancelled) return;
 setApiDepartments([]);
 setApiDepartmentsLoaded(true);
 });
 return () => {
 cancelled = true;
 };
 }, [isSubTeamAdmin, isAdminMember, assignedDepartmentsKey, assignedDepartments]);

 // Unsaved picks belong to the live Sunday; drop them when viewing history.
 useEffect(() => {
 if (isHistoryMode) {
 setAttendance([]);
 setMissingReasonIds(new Set());
 }
 }, [isHistoryMode, selectedSunday]);

 // Reset department filter if selected department no longer in available list
 const availableDepartmentNames = availableDepartments;
 useEffect(() => {
 if (
 selectedDepartmentFilter !== "All" &&
 availableDepartmentNames.length > 0 &&
 !availableDepartmentNames.includes(selectedDepartmentFilter)
 ) {
 setSelectedDepartmentFilter("All");
 }
 }, [availableDepartmentNames, selectedDepartmentFilter]);

 const handleSort = (columnKey) => {
 setSortConfig((prevConfig) => {
 if (prevConfig.key === columnKey) {
 return {
 key: columnKey,
 direction: prevConfig.direction === "asc" ? "desc" : "asc",
 };
 }
 return {
 key: columnKey,
 direction: "asc",
 };
 });
 };

 const getSortIcon = (columnKey) => {
 if (sortConfig.key !== columnKey) {
 return null;
 }
 return sortConfig.direction === "asc" ? (
 <ArrowUpIcon className="h-3 w-3 inline-block ml-1" />
 ) : (
 <ArrowDownIcon className="h-3 w-3 inline-block ml-1" />
 );
 };

 const updateAttendance = useCallback((selected, person) => {
 if (!selected?.label) {
 setAttendance((prev) => prev.filter((item) => item.workerid !== person.id));
 setMissingReasonIds((prev) => {
 if (!prev.has(person.id)) return prev;
 const next = new Set(prev);
 next.delete(person.id);
 return next;
 });
 return;
 }

 const nextStatus = selected.label;
 setPickedFrom((prev) =>
 prev.has(person.id)
 ? prev
 : new Map(prev).set(person.id, { status: person.attendance, scope: summaryScope })
 );

 if (!isAbsentStatus(nextStatus)) {
 setMissingReasonIds((prev) => {
 if (!prev.has(person.id)) return prev;
 const next = new Set(prev);
 next.delete(person.id);
 return next;
 });
 }

 setAttendance((prev) => {
 const existing = prev.find((item) => item.workerid === person.id);
 const nextEntry = {
 workerid: person.id,
 name: person.fullname,
 attendance: nextStatus,
 department: person.department || team.department,
 team: person.team || team.team,
 attendancedate: dateForAttendance,
 };
 if (isAbsentStatus(nextStatus) && existing?.reason) {
 nextEntry.reason = existing.reason;
 }
 return updateOrAddWorker(prev, nextEntry);
 });
 }, [team.department, team.team, dateForAttendance, summaryScope]);

 const updateAbsentReason = useCallback((selected, person) => {
 const nextReason = selected?.label || "";
 if (nextReason) {
 setMissingReasonIds((prev) => {
 if (!prev.has(person.id)) return prev;
 const next = new Set(prev);
 next.delete(person.id);
 return next;
 });
 }
 setAttendance((prev) => {
 const existing = prev.find((item) => item.workerid === person.id);
 const base = existing || {
 workerid: person.id,
 name: person.fullname,
 attendance: person.attendance || "Absent",
 department: person.department || team.department,
 team: person.team || team.team,
 attendancedate: dateForAttendance,
 };
 const nextEntry = { ...base, attendance: "Absent" };
 if (nextReason) {
 nextEntry.reason = nextReason;
 } else {
 delete nextEntry.reason;
 }
 return updateOrAddWorker(prev, nextEntry);
 });
 }, [team.department, team.team, dateForAttendance]);

 const saveAttendance = async () => {
 if (!attendance.length) {
 toast.info("No attendance changes to save");
 return;
 }

 const missingIds = attendance
 .filter((entry) => isAbsentStatus(entry.attendance) && !String(entry.reason || "").trim())
 .map((entry) => entry.workerid);

 if (missingIds.length > 0) {
 setMissingReasonIds(new Set(missingIds));
 toast.error(
 missingIds.length === 1
 ? "Please select a reason for the absent worker before saving."
 : `Please select a reason for all ${missingIds.length} absent workers before saving.`
 );
 return;
 }

 try {
 setAttendanceLoading(true);
 await addAttendance(attendance);
 // Move the saved picks into the cached counts so they stay right until
 // the refetch below lands, then count from the saved statuses.
 queryClient.setQueryData(summaryCountsKey, (counts) =>
 counts ? applyPendingPicks(counts, attendance, pickedFrom, summaryScope) : counts
 );
 setPickedFrom((prev) => {
 const next = new Map(prev);
 attendance.forEach((a) => next.set(a.workerid, { status: a.attendance, scope: summaryScope }));
 return next;
 });
 // Write the saved statuses into the cached breakdown rows so it stays
 // right without re-downloading every worker in scope.
 const savedById = new Map(attendance.map((a) => [a.workerid, a]));
 queryClient.setQueryData(breakdownQueryKey, (rows) =>
 Array.isArray(rows)
 ? rows.map((r) =>
 savedById.has(r.id)
 ? {
 ...r,
 attendance: savedById.get(r.id).attendance,
 reason: savedById.get(r.id).reason,
 }
 : r
 )
 : rows
 );
 setAttendance([]);
 setMissingReasonIds(new Set());
 // Refetches the table (on screen) and drops other cached attendance.
 invalidateAttendanceQueries(queryClient);
 setAttendanceLoading(false);
 toast.success("Attendance added successfully");
 } catch (error) {
 // error handling
 setAttendanceLoading(false);
 toast.error(`Error adding attendance: ${error.message}`);
 }
 };

 const debouncedSetActiveGroup = useMemo(
 () => debounce((value) => setActiveGroup(value), DEBOUNCE_INTERVAL),
 []
 );
 useEffect(() => () => debouncedSetActiveGroup.cancel(), [debouncedSetActiveGroup]);

 const handleChange = (selected) => {
 setCurrentPage(1);
 debouncedSetActiveGroup(selected?.value);
 };

 const removeWorkerData = () => {
 if (
 !deleteData.nameofrequester ||
 !deleteData.reasonfordelete ||
 !deleteData.roleofrequester
 ) {
 toast.error("Please fill all required fields");
 } else {
 setIsRemoving(true);
 removeWorker(workerId, deleteData)
 .then(() => {
 toast.success("Request submitted and pending approval");
 setIsRemoving(false);
 setModalOpen(false);
 refetchTable();
 })
 .catch((error) => {
 setIsRemoving(false);
 toast.error(`Error removing worker: ${error.message}`);
 });
 }
 };

 return (
 <div className="min-h-screen bg-cream">
 <Layout>
 <div>
 <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
 <div>
 <div className="qc-eyebrow">Attendance</div>
 <h1 className="mt-1 text-2xl sm:text-3xl font-medium text-ink-900 tracking-tight">
 {formatDepartmentDisplayName(team?.department) || "Department"}
 </h1>
 <p className="mt-1 text-sm text-ink-500">
 <span className="qc-num text-ink-700">
 {getSundayDisplayDate(selectedSunday)}
 </span>{" "}
 ·{" "}
 {selectedSunday?.includes("Sunday")
 ? "Sunday service"
 : "Midweek service"}
 </p>
 </div>
 {isAdminMember && (
 <div className="flex flex-wrap gap-2">
 {/* The workbook covers every team, so offer it on the campus-wide page only */}
 {canExportWorkbook && exportRange && (
 <button
 type="button"
 className="qc-btn-secondary"
 onClick={exportWorkbook}
 disabled={isExporting}
 >
 {isExporting ? "Exporting..." : `Export ${exportRange}`}
 </button>
 )}
 <ViewHistoryButton
 label="View history"
 link={`/attendance/history/admin/${team.department}`}
 />
 </div>
 )}
 </div>

 {/* Date Filter (Sundays only) */}
 <div className="mt-4 flex flex-wrap items-center justify-start gap-2 sm:justify-end">
 {isHistoryMode && (
 <span className="inline-flex items-center rounded-full bg-ink-100 px-2.5 py-0.5 text-xs font-medium text-ink-900">
 Viewing history
 </span>
 )}
 <span className="text-sm font-medium text-ink-700">Date Filter</span>
 <DatePicker
 id="sundayDatePicker"
 selected={selectedDate}
 onChange={(date) => {
 setSelectedDate(date);
 setCurrentPage(1);
 }}
 filterDate={isSunday}
 minDate={minSundayDate}
 maxDate={maxSundayDate}
 dateFormat="EEE, d MMM yyyy"
 className="rounded-lg border border-ink-300 bg-white px-3 py-2 text-sm text-ink-700 focus:outline-none focus:ring-2 focus:ring-ink-900/10 focus:border-ink-900 cursor-pointer"
 calendarClassName="sunday-only-calendar"
 dayClassName={(date) =>
 date.getDay() !== 0 ? "non-sunday-day" : "sunday-day"
 }
 />
 </div>

 {/* Admin Controls */}
 {isAdminMember && (
 <div className="mt-6">
 <ReactSelectDropdown
 title={isChurchAdmin ? "Select Team" : "Select Department"}
 defaultValue={{
 value: "All",
 label: "All teams/departments",
 }}
 onChange={handleChange}
 options={[
 { value: "All", label: "All teams/departments" },
 ...optionsAdmin,
 ]}
 className="w-full min-w-0 sm:w-[45%] md:w-[30%] lg:w-[25%] xl:w-[25%]"
 />
 </div>
 )}

 {/* Department filter: for sub-team-admin from API; otherwise when response has multiple departments */}
 {showDepartmentFilter && (
 <div className="mt-6">
 <ReactSelectDropdown
 title="Filter by department"
 isClearable={false}
 value={{
 value: selectedDepartmentFilter,
 label:
 selectedDepartmentFilter === "All"
 ? "All departments"
 : selectedDepartmentFilter,
 }}
 onChange={(selected) =>
 setSelectedDepartmentFilter(selected?.value ?? "All")
 }
 options={[
 { value: "All", label: "All departments" },
 ...availableDepartments.map((dept) => ({
 value: dept,
 label: dept,
 })),
 ]}
 className="w-full min-w-0 sm:w-[45%] md:w-[30%] lg:w-[25%] xl:w-[25%]"
 />
 </div>
 )}

 {/* Table Section */}
 <div className="mt-6">
 {/* Attendance Summary Cards */}
 <dl className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6">
 <div className="overflow-hidden rounded-lg border bg-white px-4 py-5 shadow sm:p-6">
 <dt className="text-sm font-medium text-ink-500">Total</dt>
 <dd className="mt-1 text-2xl font-semibold text-ink-900">
 {isLoading ? "-" : isAdminMember ? serverPagination.total : attendanceSummary.total}
 </dd>
 </div>
 <div className="overflow-hidden rounded-lg border bg-white px-4 py-5 shadow sm:p-6">
 <dt className="text-sm font-medium text-ink-500">Present</dt>
 <dd className="mt-1 text-2xl font-semibold text-forest">
 {isLoading || !summaryReady ? "-" : attendanceSummary.present}
 </dd>
 </div>
 <div className="overflow-hidden rounded-lg border bg-white px-4 py-5 shadow sm:p-6">
 <dt className="text-sm font-medium text-ink-500">Absent</dt>
 <dd className="mt-1 text-2xl font-semibold text-brick">
 {isLoading || !summaryReady ? "-" : attendanceSummary.absent}
 </dd>
 </div>
 <div className="overflow-hidden rounded-lg border bg-white px-4 py-5 shadow sm:p-6">
 <dt className="text-sm font-medium text-ink-500">Unfilled</dt>
 <dd className="mt-1 text-2xl font-semibold text-mustard">
 {isLoading || !summaryReady ? "-" : attendanceSummary.unfilled}
 </dd>
 </div>
 </dl>
 {isAdminMember && !summaryReady && (
 <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
 {summaryQuery.isError && !summaryQuery.isFetching ? (
 <>
 <p role="alert" className="text-sm text-brick">Attendance summary could not be loaded.</p>
 <button
 type="button"
 onClick={() => summaryQuery.refetch()}
 className="px-3 py-1.5 rounded-md border border-ink-300 text-sm text-ink-700 bg-white hover:bg-cream"
 >
 Retry summary
 </button>
 </>
 ) : (
 <p role="status" className="text-sm text-ink-600">Loading attendance summary…</p>
 )}
 </div>
 )}
 {canViewUnfilledDepartments && summaryReady && attendanceSummary.unfilled > 0 && (needsBreakdown || unfilledDepartments.length > 0) && (
 <div className="mb-6 rounded-lg border border-mustard/30 bg-mustard/10 px-4 py-4">
 <h2 className="text-sm font-semibold text-mustard">
 Departments with unfilled attendance
 </h2>
 {needsBreakdown ? (
 breakdownQuery.isError && !breakdownQuery.isFetching ? (
 <div className="mt-2 flex flex-wrap items-center gap-2">
 <p role="alert" className="text-sm text-brick">Departments could not be loaded.</p>
 <button
 type="button"
 onClick={() => breakdownQuery.refetch()}
 className="px-3 py-1.5 rounded-md border border-ink-300 text-sm text-ink-700 bg-white hover:bg-cream"
 >
 Retry
 </button>
 </div>
 ) : showBreakdown ? (
 <p role="status" className="mt-2 text-sm text-mustard">Loading departments…</p>
 ) : (
 <button
 type="button"
 onClick={() => setBreakdownScope(summaryScope)}
 className="mt-2 px-3 py-1.5 rounded-md border border-ink-300 text-sm text-ink-700 bg-white hover:bg-cream"
 >
 Show departments
 </button>
 )
 ) : (
 <ul className="mt-2 text-sm text-mustard list-disc list-inside space-y-1">
 {unfilledDepartments.map(({ department, count }) => (
 <li key={department}>
 {department}{" "}
 <span className="text-mustard">
 ({count} unfilled worker{count !== 1 ? "s" : ""})
 </span>
 </li>
 ))}
 </ul>
 )}
 </div>
 )}
 {isLoading ? (
 <LoadingState />
 ) : (
 <div className="space-y-4">
 {/* Desktop Table. Only one layout is mounted: rendering both and
 hiding one with CSS mounted two selects per worker. */}
 {isDesktop && (
 <div className="hidden sm:block">
 <div className="overflow-x-auto">
 <table className="min-w-full divide-y divide-ink-300">
 <thead>
 <tr>
 <th className="py-3.5 pl-4 pr-3 text-left text-sm font-semibold text-ink-900 sm:pl-0">
 S/N
 </th>
 <th className="px-3 py-3.5 text-left text-sm font-semibold text-ink-900">
 <button
 type="button"
 onClick={() => handleSort("name")}
 className="flex items-center hover:text-ink-700"
 >
 <span>Name</span>
 {getSortIcon("name")}
 </button>
 </th>
 {showDepartmentColumn && (
 <th className="px-3 py-3.5 text-left text-sm font-semibold text-ink-900">
 <button
 type="button"
 onClick={() => handleSort("department")}
 className="flex items-center hover:text-ink-700"
 >
 <span>Department</span>
 {getSortIcon("department")}
 </button>
 </th>
 )}
 <th className="px-3 py-3.5 text-left text-sm font-semibold text-ink-900">
 Birthday
 </th>
 <th className="px-3 py-3.5 text-left text-sm font-semibold text-ink-900">
 Status
 </th>
 {records.available && (
 <th className="px-3 py-3.5 text-left text-sm font-semibold text-ink-900">
 Marked by
 </th>
 )}
 </tr>
 </thead>
 <tbody className="divide-y divide-ink-200">
 {paginatedData?.map((person, idx) => (
 <tr key={person.id}>
 <td className="whitespace-nowrap py-4 pl-4 pr-3 text-sm font-medium text-ink-900 sm:pl-0">
 {pageStartIndex + idx + 1}
 </td>
 <td className="whitespace-nowrap px-3 py-4 text-sm text-ink-500">
 {person.fullname}
 </td>
 {showDepartmentColumn && (
 <td className="whitespace-nowrap px-3 py-4 text-sm text-ink-500">
 {person.department ?? "-"}
 </td>
 )}
 <td className="whitespace-nowrap px-3 py-4 text-sm text-ink-500">
 {person.birthdate}
 </td>
 <td className="whitespace-nowrap px-3 py-4 text-sm text-ink-500">
 <AttendanceDropdown
 person={person}
 pendingEntry={pendingByWorkerId.get(person.id)}
 disabled={disableForAdminRole || isHistoryMode}
 attendanceIsClosed={attendanceIsClosed}
 updateAttendance={updateAttendance}
 updateAbsentReason={updateAbsentReason}
 statusOptions={statusOptions}
 reasonOptions={reasonOptions}
 reasonMissing={missingReasonIds.has(person.id)}
 />
 </td>
 {records.available && (
 <td className="px-3 py-4 text-sm text-ink-500">
 {person.attendance ? (
 <div className="flex items-start justify-between gap-3">
 <RecordDetail record={records.byId.get(String(person.id))} status={person.attendance} />
 {canCorrect && (
 <button
 type="button"
 onClick={() => setCorrecting(person)}
 aria-label={`Correct ${person.fullname}`}
 className="qc-btn-ghost shrink-0"
 >
 Correct
 </button>
 )}
 </div>
 ) : (
 "-"
 )}
 </td>
 )}
 <td className="whitespace-nowrap px-3 py-4 text-sm text-ink-500">
 {activeDelete && !isHistoryMode && (
 <TrashIcon
 className="text-brick size-5 cursor-pointer"
 onClick={() => {
 setModalOpen(true);
 setWorkerId(person.id);
 }}
 />
 )}
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 </div>
 )}
 <Modal
 confirmText="Yes, Delete"
 title="Request to delete worker"
 onConfirm={() => removeWorkerData()}
 isOpen={modalOpen}
 onClose={() => setModalOpen(false)}
 confirmingText="Deleting..."
 formData={deleteData}
 setFormData={setDeleteData}
 />

 {correcting && (
 <CorrectionDialog
 person={correcting}
 date={recordDate}
 statusOptions={statusOptions}
 reasonOptions={reasonOptions}
 onClose={() => setCorrecting(null)}
 />
 )}

 {/* Mobile Cards */}
 {!isDesktop && (
 <div className="sm:hidden">
 <div className="space-y-4">
 {paginatedData?.map((person, idx) => (
 <div
 key={person.id}
 className="bg-white rounded-lg shadow p-4 space-y-3"
 >
 <div className="flex justify-between items-start">
 <div>
 <p className="font-medium text-ink-900">
 {person.fullname}
 </p>
 </div>
 <span className="text-sm text-ink-500">
 #{pageStartIndex + idx + 1}
 </span>
 </div>
 <div className="text-sm text-ink-500">
 <p>Birthday: {person.birthdate}</p>
 {showDepartmentColumn && person.department && (
 <p>Department: {person.department}</p>
 )}
 </div>
 {records.available && person.attendance && (
 <div className="flex items-start justify-between gap-3 border-t border-ink-200 pt-3">
 <RecordDetail record={records.byId.get(String(person.id))} status={person.attendance} />
 {canCorrect && (
 <button
 type="button"
 onClick={() => setCorrecting(person)}
 aria-label={`Correct ${person.fullname}`}
 className="qc-btn-secondary shrink-0"
 >
 Correct
 </button>
 )}
 </div>
 )}
 <div className="pt-2 flex space-x-3">
 <AttendanceDropdown
 person={person}
 pendingEntry={pendingByWorkerId.get(person.id)}
 disabled={disableForAdminRole || isHistoryMode}
 attendanceIsClosed={attendanceIsClosed}
 updateAttendance={updateAttendance}
 updateAbsentReason={updateAbsentReason}
 statusOptions={statusOptions}
 reasonOptions={reasonOptions}
 reasonMissing={missingReasonIds.has(person.id)}
 className="w-full"
 />
 {activeDelete && !isHistoryMode && (
 <TrashIcon
 className="text-brick size-9 cursor-pointer"
 onClick={() => {
 setModalOpen(true);
 setWorkerId(person.id);
 }}
 />
 )}
 </div>
 </div>
 ))}
 </div>
 </div>
 )}
 {totalPages > 1 && (
 <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
 <p className="text-sm text-ink-600">
 {totalItems === 0
 ? "Showing 0 of 0 workers"
 : `Showing ${pageStartIndex + 1}–${Math.min(
 pageStartIndex + PAGE_SIZE,
 totalItems
 )} of ${totalItems} workers`}
 </p>
 <div className="inline-flex items-center gap-2">
 <button
 type="button"
 onClick={() =>
 setCurrentPage((prev) => Math.max(1, prev - 1))
 }
 disabled={currentPageSafe === 1}
 className="px-3 py-1.5 rounded-md border border-ink-300 text-sm text-ink-700 bg-white enabled:hover:bg-cream disabled:opacity-50 disabled:cursor-not-allowed"
 >
 Previous
 </button>
 <span className="text-sm text-ink-700">
 Page {currentPageSafe} of {totalPages}
 </span>
 <button
 type="button"
 onClick={() =>
 setCurrentPage((prev) =>
 Math.min(totalPages, prev + 1)
 )
 }
 disabled={currentPageSafe === totalPages}
 className="px-3 py-1.5 rounded-md border border-ink-300 text-sm text-ink-700 bg-white enabled:hover:bg-cream disabled:opacity-50 disabled:cursor-not-allowed"
 >
 Next
 </button>
 </div>
 </div>
 )}
 </div>
 )}

 {/* Save Button */}
 {!isAdminMember && !isHistoryMode && (
 <div className="mt-6 flex flex-col items-end gap-2">
 {hasMissingAbsentReason && (
 <p role="status" className="text-xs text-brick">
 {absentWithoutReasonCount === 1
 ? "Select a reason for the absent worker to enable Save attendance."
 : `Select a reason for all ${absentWithoutReasonCount} absent workers to enable Save attendance.`}
 </p>
 )}
 <button
 type="button"
 className={`bg-ink-900 text-white px-4 py-2 rounded-lg w-full sm:w-auto ${
 (attendanceLoading || hasMissingAbsentReason) && "cursor-not-allowed opacity-50"
 }`}
 onClick={saveAttendance}
 disabled={attendanceLoading || hasMissingAbsentReason}
 >
 {attendanceLoading ? "Saving..." : "Save attendance"}
 </button>
 </div>
 )}
 </div>
 </div>
 </Layout>
 </div>
 );
}
