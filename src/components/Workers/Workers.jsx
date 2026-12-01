import { useConfirm } from "../../components/ui/ConfirmDialog";
import { useLocation, useNavigate, Link } from "react-router-dom";
import { getDepartmentByUser } from "../../utils/getDepartment";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAdminWorkers, fetchAdminWorkersPage, fetchWorkers, listSuperAdminWorkers, fetchAllSuperAdminWorkers } from "../../services/workers";
import WorkerDirectoryTable, { WorkerDetailsGrid, formatWorkerPhone } from "./WorkerDirectoryTable";
import { useWorkerAccounts } from "./useWorkerAccounts";
import { paginateRows, sortWorkers, splitName, workerFirstName, workerLastName } from "../../utils/workerSort";
import { toast } from "react-toastify";
import { getNextSunday } from "../../utils/getDate";
import ReactSelectDropdown from "../ReactSelect";
import Layout from "../Layout";
// import { getAdminSelectOptions } from "../../utils/routeObject";
// import { ADMIN_ENUMS } from "../../utils/enums";
import { checkAdminStatus } from "../../utils/checkAdminStatus";
import { useDebouncedSearch } from "../../hooks/useDebouncedSearch";
import apiRequest from "../../utils/apiClient";
import { logoutSession } from "../../utils/authSession";
import { teamsAndDepartments } from "../../utils/teams";
import { expandPermissions } from "../../utils/expandPermissions";
import { fetchTeamsAndDepartmentsForFilter } from "../../services/departments";
import { sendWorkersBallInvites } from "../../services/workersBall";
import {
 TrashIcon,
 PencilIcon,
 ChevronDownIcon,
 ChevronUpIcon,
 PaperAirplaneIcon,
} from "@heroicons/react/24/outline";
import GenericModal from "../GenericModal";
import LoadingState from "../LoadingState";
import { saveAs } from "file-saver";
import { normalizeSearchQuery } from "../../utils/search";

const normalizeSearchTerm = normalizeSearchQuery;

const PAGE_LIMIT = 50;
const EMPTY_PAGINATION = { page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 0, hasNext: false, hasPrev: false };
const DELETE_CONCURRENCY = 5;

export default function Workers() {
 const navigate = useNavigate();
 const confirm = useConfirm();
 const location = useLocation();
 const queryClient = useQueryClient();
 const authUser = useMemo(() => JSON.parse(sessionStorage.getItem("authUser")), []);

 // All hooks must be called before any conditional returns
 // Set while a delete request is in flight.
 const [isDeleting, setIsDeleting] = useState(false);
 const dateForAttendance = getNextSunday();
 const [filters, setFilters] = useState({
 department: "All",
 team: "All",
 status: "All",
 });
 const [sortConfig, setSortConfig] = useState({
 key: null,
 direction: "asc",
 });
 const team = getDepartmentByUser(location.pathname);
 // const isChurchAdmin = team.department === ADMIN_ENUMS.ADMIN_DEPARTMENT;
 const isSuperAdmin = team.department === "Super Admin";
 const isAdminMember = checkAdminStatus(location.pathname);
 // const optionsAdmin = getAdminSelectOptions(
 // isChurchAdmin || isSuperAdmin,
 // team
 // );
 const [filterModalOpen, setFilterModalOpen] = useState(false);
 const [expandedRows, setExpandedRows] = useState(new Set());
 const [availableDepartments, setAvailableDepartments] = useState([]);
 const [searchTerm, setSearchTerm] = useState("");
 // The input updates searchTerm on every key; requests follow the debounced value.
 const { debouncedSearch, search: debouncedSearchTerm } = useDebouncedSearch();
 const [selectedWorkers, setSelectedWorkers] = useState(new Set());
 const [isSelectAll, setIsSelectAll] = useState(false);
 const [isExporting, setIsExporting] = useState(false);
 const [isSendingBallInvites, setIsSendingBallInvites] = useState(false);
 const [invitingSingleWorkerId, setInvitingSingleWorkerId] = useState(null);

 const [filterOptions, setFilterOptions] = useState({
 departments: [{ value: "All", label: "All Departments" }],
 teams: [{ value: "All", label: "All Teams" }],
 });
 const [apiDepartmentsByTeam, setApiDepartmentsByTeam] = useState(null);

 // Generate fallback filter options from teamsAndDepartments
 const generateFallbackFilterOptions = () => {
 // Get all unique departments from teamsAndDepartments
 const allDepartments = new Set();
 teamsAndDepartments.forEach((team) => {
 if (Array.isArray(team.department)) {
 team.department.forEach((dept) => allDepartments.add(dept));
 }
 });

 // Get all teams
 const allTeams = teamsAndDepartments.map((team) => team.team);

 return {
 departments: [
 { value: "All", label: "All Departments" },
 ...Array.from(allDepartments)
 .sort()
 .map((dept) => ({ value: dept, label: dept })),
 ],
 teams: [
 { value: "All", label: "All Teams" },
 ...allTeams.sort().map((team) => ({ value: team, label: team })),
 ],
 };
 };

 const fallbackFilterOptions = useMemo(() => generateFallbackFilterOptions(), []);

 // One cached query per role, filter, search and page, so going back to a
 // page already seen (e.g. after opening a worker) is instant. Super admins
 // use the super-admin listing, team admins page on the server, other roles
 // load their department. Superseded requests are ignored by React Query.
 const role = isSuperAdmin ? "super" : isAdminMember ? "admin" : "member";
 const search = normalizeSearchTerm(debouncedSearchTerm);
 // Any filter or search change starts again from page 1.
 // Any filter, search or sort change starts again from page 1.
 const listKey = JSON.stringify([filters, search, sortConfig]);
 const [pageState, setPageState] = useState({ key: listKey, page: 1 });
 const page = pageState.key === listKey ? pageState.page : 1;
 const setPage = useCallback((next) => setPageState({ key: listKey, page: next }), [listKey]);

 const handleSort = (key) => {
 setSortConfig((prev) => {
 if (prev.key === key) {
 return {
 key,
 direction: prev.direction === "asc" ? "desc" : "asc",
 };
 }
 return { key, direction: "asc" };
 });
 };

 const workersQueryKey = [
 "workersList",
 role,
 filters.team,
 filters.department,
 filters.status,
 search,
 role === "member" ? team.department : null,
 role === "member" ? null : page,
 dateForAttendance,
 role === "member" ? null : sortConfig.key,
 role === "member" || !sortConfig.key ? null : sortConfig.direction,
 ];

 const {
 data: listData,
 isLoading: isFirstLoad,
 isPlaceholderData,
 error: listError,
 } = useQuery({
 queryKey: workersQueryKey,
 queryFn: async () => {
 // A sorted list is ordered across every matching worker, not just one
 // page, so the full set is collected, sorted and paged here.
 const sorted = role !== "member" && Boolean(sortConfig.key);
 if (role === "super") {
 const status = filters.status && filters.status !== "All" ? filters.status : undefined;
 if (sorted) {
 const all = await fetchAllSuperAdminWorkers({ search, team: filters.team, department: filters.department, status });
 return paginateRows(sortWorkers(all, sortConfig), page, PAGE_LIMIT);
 }
 return listSuperAdminWorkers({
 page,
 limit: PAGE_LIMIT,
 search,
 team: filters.team,
 department: filters.department,
 status: filters.status && filters.status !== "All" ? filters.status : undefined,
 });
 }
 // Filter out team name from permissions (team name shouldn't be in permissions array)
 const permissions = expandPermissions(authUser).filter((perm) => perm !== authUser?.team);
 if (role === "admin") {
 if (sorted) {
 const all = await fetchAdminWorkers("All", "All", dateForAttendance, search, permissions);
 return paginateRows(sortWorkers(all, sortConfig), page, PAGE_LIMIT);
 }
 return fetchAdminWorkersPage("All", "All", dateForAttendance, permissions, { page, limit: PAGE_LIMIT, search });
 }
 return { data: await fetchWorkers(team.department, dateForAttendance, permissions, search), pagination: null };
 },
 placeholderData: (prev) => prev,
 });
 const rawData = listData?.data ?? [];
 const data = useMemo(() => {
 let rows = rawData;
 // The super-admin endpoint filters status server-side; re-filtering its page would shorten it.
 if (role !== "super" && filters.status && filters.status !== "All") {
 rows = rows.filter((w) => (w.status || "ACTIVE") === filters.status);
 }
 return sortWorkers(rows, sortConfig);
 }, [rawData, role, filters.status, sortConfig]);
 const pagination = listData?.pagination ?? EMPTY_PAGINATION;
 const isLoading = isFirstLoad || isPlaceholderData || isDeleting;
 const accounts = useWorkerAccounts(data, { canInvite: () => isSuperAdmin || isAdminMember });
 const selectedRows = data.filter((worker) => selectedWorkers.has(worker.id));
 const invitableCount = accounts.invitableCount(selectedRows);

 useEffect(() => {
 if (!listError) return;
 // Check if it's an authentication error
 if (listError.message.includes("401") || listError.message.includes("Unauthorized")) {
 toast.error("Authentication failed. Please log in again.");
 logoutSession();
 navigate("/login");
 } else {
 toast.error(`Error loading workers: ${listError.message}`);
 }
 }, [listError, navigate]);

 /** Refetch after deletes; step back a page if the current one emptied. */
 const refreshAfterDelete = async () => {
 await queryClient.invalidateQueries({ queryKey: ["workersList"] });
 const fresh = queryClient.getQueryData(workersQueryKey);
 if (role === "super" && page > 1 && Array.isArray(fresh?.data) && fresh.data.length === 0) {
 setPage(page - 1);
 }
 };

 const clearSelection = useCallback(() => {
 setSelectedWorkers(new Set());
 setIsSelectAll(false);
 }, []);

 const updateDepartmentsForTeam = useCallback((selectedTeam) => {
 if (apiDepartmentsByTeam && isSuperAdmin) {
 if (selectedTeam === "All") {
 const allDepts = new Set();
 Object.values(apiDepartmentsByTeam).forEach((arr) => {
 (arr || []).forEach((d) => allDepts.add(d));
 });
 setAvailableDepartments([
 { value: "All", label: "All Departments" },
 ...[...allDepts].sort().map((dept) => ({ value: dept, label: dept })),
 ]);
 } else {
 const depts = apiDepartmentsByTeam[selectedTeam];
 setAvailableDepartments([
 { value: "All", label: "All Departments" },
 ...(Array.isArray(depts) ? depts.sort() : []).map((dept) => ({ value: dept, label: dept })),
 ]);
 }
 return;
 }

 if (selectedTeam === "All") {
 const allDepartments = new Set();
 teamsAndDepartments.forEach((team) => {
 if (Array.isArray(team.department)) {
 team.department.forEach((dept) => allDepartments.add(dept));
 }
 });
 setAvailableDepartments([
 { value: "All", label: "All Departments" },
 ...Array.from(allDepartments)
 .sort()
 .map((dept) => ({ value: dept, label: dept })),
 ]);
 } else {
 const teamData = teamsAndDepartments.find(
 (team) => team.team === selectedTeam
 );
 if (teamData && Array.isArray(teamData.department)) {
 setAvailableDepartments([
 { value: "All", label: "All Departments" },
 ...teamData.department
 .sort()
 .map((dept) => ({ value: dept, label: dept })),
 ]);
 } else {
 setAvailableDepartments([{ value: "All", label: "All Departments" }]);
 }
 }
 }, [apiDepartmentsByTeam, isSuperAdmin]);

 // A new filter, search or page clears the selection.
 useEffect(() => {
 clearSelection();
 }, [listKey, page, clearSelection]);

 // Load filter options. Only super admins can open the filter modal, so
 // other roles skip this entirely.
 useEffect(() => {
 if (!isSuperAdmin) return;
 const loadFilterOptions = async () => {
 try {
 const { teams, departments, departmentsByTeam } = await fetchTeamsAndDepartmentsForFilter();
 setFilterOptions({ teams, departments });
 setApiDepartmentsByTeam(departmentsByTeam || null);
 } catch (_) {
 setFilterOptions(fallbackFilterOptions);
 setApiDepartmentsByTeam(null);
 }
 };

 loadFilterOptions();
 }, [isSuperAdmin, fallbackFilterOptions]);

 // Initialize available departments when API data loads (super-admin)
 useEffect(() => {
 if (isSuperAdmin) {
 updateDepartmentsForTeam(filters.team);
 }
 }, [isSuperAdmin, apiDepartmentsByTeam, filters.team, updateDepartmentsForTeam]);

 const handleFilterChange = (filterType, value) => {
 setFilters((prev) => {
 const newFilters = {
 ...prev,
 [filterType]: value,
 };

 // If team changes, update available departments for that team
 if (filterType === "team") {
 updateDepartmentsForTeam(value);
 newFilters.department = "All"; // Reset department when team changes
 }

 return newFilters;
 });
 };

 const clearAllFilters = () => {
 setFilters({
 department: "All",
 team: "All",
 status: "All",
 });
 // Reset to all departments when clearing filters
 updateDepartmentsForTeam("All");
 };

 // Search functionality
 const handleSearch = (term) => {
 setSearchTerm(term);
 debouncedSearch(term);
 };

 const clearSearch = () => {
 setSearchTerm("");
 debouncedSearch("");
 debouncedSearch.flush();
 };

 const openFilterModal = () => {
 setFilterModalOpen(true);
 };

 const closeFilterModal = () => {
 setFilterModalOpen(false);
 };

 const applyFilters = () => {
 setFilterModalOpen(false);
 // The useEffect will automatically trigger when filters change
 };

 const deleteWorker = async (workerId) => {
 if (!workerId) {
 toast.error("Invalid worker ID");
 return;
 }

 // Strong confirmation dialog for deletion
 const confirmed = await confirm({
      title: "Delete worker permanently",
      message: "This removes the worker and all of their records. It cannot be undone.",
      confirmLabel: "Delete worker",
      danger: true,
      requireText: "DELETE",
    });
    if (!confirmed) return;

 setIsDeleting(true);
 try {
 await apiRequest("DELETE", `/api/super/admin/${workerId}/workers`);

 toast.success("Worker deleted successfully");

 // Refresh the data
 await refreshAfterDelete();
 } catch (error) {
 toast.error("Failed to delete worker");
 } finally {
 setIsDeleting(false);
 }
 };

 const handleEditWorker = (workerId) => {
 // Navigate to view/edit worker page
 navigate(`/worker/${workerId}`);
 };

 // Multi-select functionality
 const handleSelectWorker = (workerId) => {
 const newSelectedWorkers = new Set(selectedWorkers);
 if (newSelectedWorkers.has(workerId)) {
 newSelectedWorkers.delete(workerId);
 } else {
 newSelectedWorkers.add(workerId);
 }
 setSelectedWorkers(newSelectedWorkers);
 setIsSelectAll(newSelectedWorkers.size === data.length && data.length > 0);
 };

 const handleSelectAll = () => {
 if (isSelectAll) {
 setSelectedWorkers(new Set());
 setIsSelectAll(false);
 } else {
 const allWorkerIds = new Set(data.map(worker => worker.id));
 setSelectedWorkers(allWorkerIds);
 setIsSelectAll(true);
 }
 };

 // Request the selected server page.
 const handlePagination = (newPage) => {
 if (newPage < 1) return;
 setPage(newPage);
 };

 const bulkDeleteWorkers = async () => {
 if (selectedWorkers.size === 0) {
 toast.error("No workers selected for deletion");
 return;
 }

 // Strong confirmation dialog for bulk deletion
 const confirmed = await confirm({
      title: "Delete selected workers permanently",
      message: `This removes ${selectedWorkers.size} worker(s) and all of their records. It cannot be undone.`,
      confirmLabel: "Delete workers",
      danger: true,
      requireText: "DELETE ALL",
    });
    if (!confirmed) return;

 setIsDeleting(true);
 try {
 const workerIds = Array.from(selectedWorkers);
 let successCount = 0;
 let errorCount = 0;

 // A few deletes at a time rather than strictly one after another.
 for (let i = 0; i < workerIds.length; i += DELETE_CONCURRENCY) {
 const results = await Promise.allSettled(
 workerIds
 .slice(i, i + DELETE_CONCURRENCY)
 .map((workerId) => apiRequest("DELETE", `/api/super/admin/${workerId}/workers`))
 );
 results.forEach((r) => (r.status === "fulfilled" ? successCount++ : errorCount++));
 }

 if (successCount > 0) {
 toast.success(`${successCount} worker(s) deleted successfully`);
 }
 if (errorCount > 0) {
 toast.error(`Failed to delete ${errorCount} worker(s).`);
 }

 clearSelection();

 // Refresh the data
 await refreshAfterDelete();
 } catch (error) {
 toast.error(`Failed to delete workers: ${error.message}`);
 } finally {
 setIsDeleting(false);
 }
 };

 const bulkInviteWorkersToBall = async () => {
 if (selectedWorkers.size === 0 || isSendingBallInvites) {
 return;
 }
 setIsSendingBallInvites(true);
 try {
 const workerIds = Array.from(selectedWorkers);
 const res = await sendWorkersBallInvites(workerIds);
 if (res.sentCount > 0) {
 toast.success(
 `Sent ${res.sentCount} Workers Ball invite${
 res.sentCount === 1 ? "" : "s"
 }${res.skippedCount > 0 ? ` (${res.skippedCount} skipped)` : ""}.`
 );
 } else if (res.skippedCount > 0) {
 toast.info(`No new invites sent (${res.skippedCount} skipped).`);
 } else {
 toast.success(res.message || "Workers Ball invites processed.");
 }
 clearSelection();
 } catch (error) {
 toast.error(error?.message || "Failed to send Workers Ball invites.");
 } finally {
 setIsSendingBallInvites(false);
 }
 };

 const inviteSingleWorkerToBall = async (workerId, displayName = "") => {
 if (!workerId || invitingSingleWorkerId) return;
 setInvitingSingleWorkerId(workerId);
 try {
 const res = await sendWorkersBallInvites([workerId]);
 if (res.sentCount > 0) {
 const sentItem = res.sent?.[0];
 toast.success(
 `Workers Ball invite sent to ${displayName || `Worker #${workerId}`}${
 sentItem?.email ? ` (${sentItem.email})` : ""
 }.`
 );
 } else if (res.skippedCount > 0) {
 toast.info(
 res.skipped?.[0]?.reason ||
 `Invite skipped for ${displayName || `Worker #${workerId}`}.`
 );
 } else {
 toast.success(res.message || "Invite processed.");
 }
 } catch (error) {
 toast.error(error?.message || "Failed to send Workers Ball invite.");
 } finally {
 setInvitingSingleWorkerId(null);
 }
 };

 const toggleRowExpansion = (workerId) => {
 const newExpandedRows = new Set(expandedRows);
 if (newExpandedRows.has(workerId)) {
 newExpandedRows.delete(workerId);
 } else {
 newExpandedRows.add(workerId);
 }
 setExpandedRows(newExpandedRows);
 };

 // Export teams to CSV
 const exportTeamsToCSV = async () => {
 setIsExporting(true);
 toast.info("Preparing export...");
 try {
 const statusFilter = filters.status && filters.status !== "All" ? filters.status : undefined;
 const fetchedWorkers = await fetchAllSuperAdminWorkers({
 search: normalizeSearchTerm(searchTerm),
 team: filters.team,
 department: filters.department,
 status: statusFilter,
 });
 const workers = fetchedWorkers;
 if (!workers.length) {
 toast.error("No workers to export");
 return;
 }

 const authUser = JSON.parse(sessionStorage.getItem("authUser") || "null");
 const safe = (value) =>
 String(value || "department")
 .trim()
 .replace(/[^a-z0-9_-]+/gi, "_")
 .replace(/_+/g, "_")
 .replace(/^_+|_+$/g, "");
 const ts = (() => {
 const d = new Date();
 const yyyy = d.getFullYear();
 const mm = String(d.getMonth() + 1).padStart(2, "0");
 const dd = String(d.getDate()).padStart(2, "0");
 const hh = String(d.getHours()).padStart(2, "0");
 const min = String(d.getMinutes()).padStart(2, "0");
 return `${yyyy}-${mm}-${dd}_${hh}-${min}`;
 })();
 const deptNameForFile = authUser?.department || authUser?.team || "department";

 // Group workers by team
 const workersByTeam = {};
 workers.forEach((worker) => {
 const team = worker.team || "Unassigned";
 if (!workersByTeam[team]) {
 workersByTeam[team] = [];
 }
 workersByTeam[team].push(worker);
 });

 // Sort teams alphabetically
 const sortedTeams = Object.keys(workersByTeam).sort();

 // Build CSV content
 const headers = [
 "Team",
 "Worker ID",
 "First Name",
 "Last Name",
 "Other Name",
 "Email",
 "Phone Number",
 "Department",
 "Role",
 "Employment Status",
 "Marital Status",
 "Birthdate",
 "Age Range",
 "Gender",
 "Address",
 "Status",
 ];

 const escapeCSV = (value) => {
 if (value === null || value === undefined) return "";
 const stringValue = String(value);
 if (
 stringValue.includes(",") ||
 stringValue.includes('"') ||
 stringValue.includes("\n")
 ) {
 return `"${stringValue.replace(/"/g, '""')}"`;
 }
 return stringValue;
 };

 const rows = [];
 
 // Add rows for each team
 sortedTeams.forEach((team) => {
 const teamWorkers = workersByTeam[team];
 teamWorkers.forEach((worker, idx) => {
 const firstName =
 worker.firstname || splitName(worker.fullname).firstName;
 const lastName =
 worker.lastname || splitName(worker.fullname).lastName;
 
 rows.push([
 idx === 0 ? team : "", // Only show team name in first row of each team
 worker.id || worker.workerid || "",
 firstName || "",
 lastName || "",
 worker.othername || "",
 worker.email || "N/A",
 worker.phonenumber || "N/A",
 worker.department || "N/A",
 worker.workerrole || worker.role || "Worker",
 worker.employment || "N/A",
 worker.maritalstatus || "N/A",
 worker.birthdate || "N/A",
 worker.agerange || "N/A",
 worker.gender || "N/A",
 worker.address || "N/A",
 worker.status || "ACTIVE",
 ]);
 });
 });

 const csvContent = [
 headers.map(escapeCSV).join(","),
 ...rows.map((row) => row.map(escapeCSV).join(",")),
 ].join("\n");

 const blob = new Blob([csvContent], {
 type: "text/csv;charset=utf-8;",
 });
 const fileName = `${safe(deptNameForFile)}_workers_${ts}.csv`;
 saveAs(blob, fileName);

 const totalWorkers = workers.length;
 const totalTeams = sortedTeams.length;
 toast.success(
 `Exported ${totalWorkers} worker(s) across ${totalTeams} team(s) to CSV`
 );
 } catch (error) {
 toast.error("Failed to export teams to CSV");
 } finally {
 setIsExporting(false);
 }
 };

 const statsHref = (person) =>
 `/worker/${person.id}/attendance?department=${encodeURIComponent(person.department || "")}&team=${encodeURIComponent(person.team || "")}`;
 const rowLink = (person, text, className) => (
 <Link to={statsHref(person)} onClick={(e) => e.stopPropagation()} className={className}>
 {text}
 </Link>
 );
 const directoryColumns = [
 { key: "id", header: "ID", sortKey: "id", className: "font-medium text-ink-900", render: (person, idx) => person.id || person.workerid || idx + 1 },
 { key: "firstname", header: "First Name", sortKey: "firstname", render: (person) => rowLink(person, workerFirstName(person), "text-ink-900 hover:underline") },
 { key: "lastname", header: "Last Name", sortKey: "lastname", render: (person) => rowLink(person, workerLastName(person), "text-ink-900 hover:underline") },
 { key: "phone", header: "Phone Number", render: (person) => formatWorkerPhone(person.phonenumber) },
 { key: "department", header: "Department", sortKey: "department", render: (person) => person.department },
 { key: "team", header: "Team", sortKey: "team", render: (person) => person.team },
 { key: "role", header: "Role", sortKey: "role", render: (person) => rowLink(person, person.workerrole || person.role || "Worker", "text-ink-500 hover:text-ink-900 hover:underline") },
 {
 key: "status",
 header: "Status",
 sortKey: "status",
 render: (person) => (
 <span
 className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
 person.status === "PENDING_ADD"
 ? "bg-mustard/10 text-mustard"
 : person.status === "PENDING_DELETE"
 ? "bg-brick/10 text-brick"
 : "bg-forest/10 text-forest"
 }`}
 >
 {person.status || "ACTIVE"}
 </span>
 ),
 },
 accounts.column,
 {
 key: "actions",
 header: "Actions",
 interactive: true,
 className: "text-ink-900",
 render: (person) => {
 const isExpanded = expandedRows.has(person.id);
 return (
 <div className="flex space-x-2">
 <button
 type="button"
 onClick={() => toggleRowExpansion(person.id)}
 className="text-ink-600 hover:text-ink-900"
 title={isExpanded ? "Collapse" : "Expand"}
 aria-label={isExpanded ? "Collapse" : "Expand"}
 >
 {isExpanded ? <ChevronUpIcon className="h-4 w-4" /> : <ChevronDownIcon className="h-4 w-4" />}
 </button>
 <button
 type="button"
 onClick={() => handleEditWorker(person.id)}
 className="text-ink-900 hover:text-ink-900"
 title="Edit Worker"
 aria-label="Edit Worker"
 >
 <PencilIcon className="h-4 w-4" />
 </button>
 {isSuperAdmin && (
 <button
 type="button"
 onClick={() => inviteSingleWorkerToBall(person.id, `${workerFirstName(person)} ${workerLastName(person)}`.trim())}
 disabled={invitingSingleWorkerId === person.id}
 className="text-sienna hover:text-sienna-dark disabled:opacity-50"
 title="Invite to Workers Ball"
 aria-label="Invite to Workers Ball"
 >
 <PaperAirplaneIcon className="h-4 w-4" />
 </button>
 )}
 <button
 type="button"
 onClick={() => deleteWorker(person.id)}
 className="text-brick hover:text-brick/80"
 title="Delete Worker"
 aria-label="Delete Worker"
 >
 <TrashIcon className="h-4 w-4" />
 </button>
 </div>
 );
 },
 },
 ];

 return (
 <div className="px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
 <Layout>
 <div>
 {/* Header Section */}
 <div className="flex flex-col sm:flex-row sm:items-center gap-4">
 <div className="flex-1">
 <h1 className="text-lg sm:text-xl font-semibold text-ink-900">
 Workers
 </h1>
 </div>
 <div className="self-start sm:self-center flex flex-wrap gap-2">
 {isSuperAdmin && (
 <button
 className="bg-sienna px-3 py-1.5 sm:px-4 sm:py-2 text-white rounded-lg text-xs sm:text-sm font-medium hover:bg-sienna-dark"
 onClick={() => navigate("/team-mismatch")}
 >
 Team Mismatch
 </button>
 )}
 <button
 className="bg-mustard px-3 py-1.5 sm:px-4 sm:py-2 text-white rounded-lg text-xs sm:text-sm font-medium hover:bg-mustard/80"
 onClick={() => navigate("/pending-workers")}
 >
 Pending Workers
 </button>
 <button
 className="bg-forest px-3 py-1.5 sm:px-4 sm:py-2 text-white rounded-lg text-xs sm:text-sm font-medium hover:bg-forest/80"
 onClick={() => navigate("/add-worker")}
 >
 Add Worker
 </button>
 <button
 className="bg-purple-600 px-3 py-1.5 sm:px-4 sm:py-2 text-white rounded-lg text-xs sm:text-sm font-medium hover:bg-purple-700"
 onClick={exportTeamsToCSV}
 disabled={isLoading || isExporting || pagination.total === 0}
 >
 Export
 </button>
 <button
 className="bg-ink-500 px-3 py-1.5 sm:px-4 sm:py-2 text-white rounded-lg text-xs sm:text-sm font-medium hover:bg-ink-600"
 onClick={() => {
 setPage(1);
 queryClient.invalidateQueries({ queryKey: ["workersList"] });
 }}
 >
 Refresh
 </button>
 </div>
 </div>

 {/* Bulk Actions Section */}
 {selectedWorkers.size > 0 && (
 <div className="mt-4 p-4 bg-mustard/10 border border-mustard/30 rounded-lg">
 <div className="flex items-center justify-between">
 <div className="flex items-center space-x-4">
 <span className="text-sm font-medium text-mustard">
 {selectedWorkers.size} worker(s) selected
 </span>
 <button
 onClick={clearSelection}
 className="text-sm text-mustard hover:text-mustard/80 font-medium"
 >
 Clear Selection
 </button>
 </div>
 <div className="flex flex-wrap gap-2">
 {invitableCount > 0 && (
 <button
 type="button"
 onClick={() => accounts.inviteMany(selectedRows)}
 disabled={isLoading || accounts.isSending}
 className="bg-ink-900 px-4 py-2 text-white rounded-lg text-sm font-medium hover:bg-black disabled:opacity-50 disabled:cursor-not-allowed"
 >
 {accounts.isSending ? "Sending…" : `Send account invites (${invitableCount})`}
 </button>
 )}
 {isSuperAdmin && (
 <button
 onClick={bulkInviteWorkersToBall}
 disabled={isLoading || isSendingBallInvites}
 className="inline-flex items-center gap-1.5 bg-sienna px-4 py-2 text-white rounded-lg text-sm font-medium hover:bg-sienna-dark disabled:opacity-50 disabled:cursor-not-allowed"
 >
 <PaperAirplaneIcon className="h-4 w-4" />
 {isSendingBallInvites
 ? "Sending Invites..."
 : `Invite to Workers Ball (${selectedWorkers.size})`}
 </button>
 )}
 <button
 onClick={bulkDeleteWorkers}
 disabled={isLoading}
 className="bg-brick px-4 py-2 text-white rounded-lg text-sm font-medium hover:bg-brick/80 disabled:opacity-50 disabled:cursor-not-allowed"
 >
 {isLoading ? "Deleting..." : `Delete Selected (${selectedWorkers.size})`}
 </button>
 </div>
 </div>
 </div>
 )}
 </div>

 {/* Search and Filter Section */}
 <div className="mt-6">
 <div className="flex flex-col sm:flex-row gap-4">
 <div className="flex-1">
 <div className="relative">
 <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
 <svg
 className="h-5 w-5 text-ink-400"
 fill="none"
 stroke="currentColor"
 viewBox="0 0 24 24"
 >
 <path
 strokeLinecap="round"
 strokeLinejoin="round"
 strokeWidth={2}
 d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
 />
 </svg>
 </div>
 <input
 type="text"
 placeholder="Search by full name or phone number..."
 value={searchTerm}
 onChange={(e) => handleSearch(e.target.value)}
 className="block w-full pl-10 pr-3 py-2 border border-ink-300 rounded-md leading-5 bg-white placeholder:text-ink-500 focus:outline-none focus:placeholder:text-ink-400 focus:ring-1 focus:ring-ink-900/10 focus:border-ink-900 sm:text-sm"
 />
 {searchTerm && (
 <button
 onClick={clearSearch}
 className="absolute inset-y-0 right-0 pr-3 flex items-center"
 >
 <svg
 className="h-5 w-5 text-ink-400 hover:text-ink-600"
 fill="none"
 stroke="currentColor"
 viewBox="0 0 24 24"
 >
 <path
 strokeLinecap="round"
 strokeLinejoin="round"
 strokeWidth={2}
 d="M6 18L18 6M6 6l12 12"
 />
 </svg>
 </button>
 )}
 </div>
 </div>
 
 {/* Filter Button */}
 {isSuperAdmin && (
 <div className="flex-shrink-0">
 <button
 onClick={openFilterModal}
 className="inline-flex items-center px-4 py-2 border border-ink-300 rounded-md text-sm font-medium text-ink-700 bg-white hover:bg-cream focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-ink-900/10"
 >
 <svg
 className="w-4 h-4 mr-2"
 fill="none"
 stroke="currentColor"
 viewBox="0 0 24 24"
 >
 <path
 strokeLinecap="round"
 strokeLinejoin="round"
 strokeWidth={2}
 d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.707A1 1 1 0 013 7V4z"
 />
 </svg>
 Filter Workers
 </button>
 </div>
 )}
 </div>
 </div>

 {/* Active Filters Display */}
 {isSuperAdmin && Object.values(filters).some((filter) => filter !== "All") && (
 <div className="mt-4 flex items-center space-x-2">
 <span className="text-sm text-ink-500">
 Active filters:
 </span>
 {Object.entries(filters)
 .filter(([_, value]) => value !== "All")
 .map(([key, value]) => (
 <span
 key={key}
 className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-ink-100 text-ink-900"
 >
 {key}: {value}
 <button
 onClick={() => handleFilterChange(key, "All")}
 className="ml-1 inline-flex items-center justify-center w-4 h-4 rounded-full text-blue-400 hover:bg-blue-200 hover:text-ink-900"
 >
 <svg
 className="w-3 h-3"
 fill="none"
 stroke="currentColor"
 viewBox="0 0 24 24"
 >
 <path
 strokeLinecap="round"
 strokeLinejoin="round"
 strokeWidth={2}
 d="M6 18L18 6M6 6l12 12"
 />
 </svg>
 </button>
 </span>
 ))}
 <button
 onClick={clearAllFilters}
 className="text-xs text-brick hover:text-brick/80 font-medium"
 >
 Clear All
 </button>
 </div>
 )}

 {/* Table Section */}
 <div className="mt-6">
 <div className="bg-white rounded-lg border border-ink-200">
 {isLoading ? (
 <div className="p-8">
 <LoadingState />
 </div>
 ) : (
 <WorkerDirectoryTable
 columns={directoryColumns}
 rows={Array.isArray(data) ? data : []}
 sort={sortConfig}
 onSort={handleSort}
 selection={{
 allChecked: isSelectAll,
 onToggleAll: handleSelectAll,
 isChecked: (person) => selectedWorkers.has(person.id),
 onToggle: (person) => handleSelectWorker(person.id),
 }}
 getRowHref={statsHref}
 isExpanded={(person) => expandedRows.has(person.id)}
 renderDetails={(person) => (
 <WorkerDetailsGrid
 items={[
 { label: "Other Name", value: person.othername },
 { label: "Email Address", value: person.email },
 { label: "Marital Status", value: person.maritalstatus },
 { label: "Birthday", value: person.birthdate },
 { label: "Age Range", value: person.agerange },
 { label: "Gender", value: person.gender },
 { label: "Address", value: person.address, wide: true },
 { label: "Employment Status", value: person.employment },
 { label: "Worker Role", value: person.workerrole || person.role },
 { label: "Occupation", value: person.occupation },
 ]}
 />
 )}
 empty={
 <>
 <p className="text-lg font-medium text-ink-900 mb-2">No workers found</p>
 {Object.values(filters).some((filter) => filter !== "All") && (
 <p className="text-sm text-ink-500">Try adjusting your filters to see more results.</p>
 )}
 </>
 }
 />
 )}

 {/* Pagination Controls */}
 {(isSuperAdmin || isAdminMember) && pagination.total > 0 && (
 <div className="px-6 py-4 border-t border-ink-200 bg-cream">
 <div className="flex items-center justify-between">
 <div className="flex items-center text-sm text-ink-700">
 <span>
 Showing {(pagination.page - 1) * pagination.limit + 1}{" "}
 to{" "}
 {Math.min(
 pagination.page * pagination.limit,
 pagination.total
 )}{" "}
 of {pagination.total} results
 </span>
 </div>

 <div className="flex items-center space-x-1">
 {/* Previous Button */}
 <button
 onClick={() => handlePagination(pagination.page - 1)}
 disabled={!pagination.hasPrev}
 className={`px-3 py-1 min-h-touch min-w-touch text-sm font-medium rounded-md ${
 pagination.hasPrev
 ? "text-ink-700 bg-white border border-ink-300 hover:bg-cream"
 : "text-ink-400 bg-cream-200 border border-ink-200 cursor-not-allowed"
 }`}
 >
 ←
 </button>

 {/* Page Numbers - Always show first and last page */}
 {(() => {
 const currentPage = pagination.page;
 const totalPages = pagination.totalPages;
 const pages = [];

 if (totalPages <= 7) {
 // If 7 or fewer pages, show all
 for (let i = 1; i <= totalPages; i++) {
 pages.push(
 <button
 key={i}
 onClick={() => handlePagination(i)}
 className={`px-3 py-1 min-h-touch min-w-touch text-sm font-medium rounded-md ${
 currentPage === i
 ? "bg-ink-900 text-white"
 : "text-ink-700 bg-white border border-ink-300 hover:bg-cream"
 }`}
 >
 {i}
 </button>
 );
 }
 } else {
 // Always show first page
 pages.push(
 <button
 key={1}
 onClick={() => handlePagination(1)}
 className={`px-3 py-1 min-h-touch min-w-touch text-sm font-medium rounded-md ${
 currentPage === 1
 ? "bg-ink-900 text-white"
 : "text-ink-700 bg-white border border-ink-300 hover:bg-cream"
 }`}
 >
 1
 </button>
 );

 // Show ellipsis if current page is far from start
 if (currentPage > 4) {
 pages.push(
 <span key="ellipsis1" className="px-2 py-1 text-sm text-ink-500">
 ...
 </span>
 );
 }

 // Show pages around current page
 let startPage = Math.max(2, currentPage - 1);
 let endPage = Math.min(totalPages - 1, currentPage + 1);

 // Adjust if we're near the beginning or end
 if (currentPage <= 3) {
 endPage = Math.min(5, totalPages - 1);
 }
 if (currentPage >= totalPages - 2) {
 startPage = Math.max(2, totalPages - 4);
 }

 for (let i = startPage; i <= endPage; i++) {
 if (i !== 1 && i !== totalPages) {
 pages.push(
 <button
 key={i}
 onClick={() => handlePagination(i)}
 className={`px-3 py-1 min-h-touch min-w-touch text-sm font-medium rounded-md ${
 currentPage === i
 ? "bg-ink-900 text-white"
 : "text-ink-700 bg-white border border-ink-300 hover:bg-cream"
 }`}
 >
 {i}
 </button>
 );
 }
 }

 // Show ellipsis if current page is far from end
 if (currentPage < totalPages - 3) {
 pages.push(
 <span key="ellipsis2" className="px-2 py-1 text-sm text-ink-500">
 ...
 </span>
 );
 }

 // Always show last page
 pages.push(
 <button
 key={totalPages}
 onClick={() => handlePagination(totalPages)}
 className={`px-3 py-1 min-h-touch min-w-touch text-sm font-medium rounded-md ${
 currentPage === totalPages
 ? "bg-ink-900 text-white"
 : "text-ink-700 bg-white border border-ink-300 hover:bg-cream"
 }`}
 >
 {totalPages}
 </button>
 );
 }

 return pages;
 })()}

 {/* Next Button */}
 <button
 onClick={() => handlePagination(pagination.page + 1)}
 disabled={!pagination.hasNext}
 className={`px-3 py-1 min-h-touch min-w-touch text-sm font-medium rounded-md ${
 pagination.hasNext
 ? "text-ink-700 bg-white border border-ink-300 hover:bg-cream"
 : "text-ink-400 bg-cream-200 border border-ink-200 cursor-not-allowed"
 }`}
 >
 →
 </button>
 </div>
 </div>
 </div>
 )}
 </div>

 </div>

 {/* Filter Modal */}
 <GenericModal
 isOpen={filterModalOpen}
 onClose={closeFilterModal}
 title="Filter Workers"
 size="large"
 >
 <div className="space-y-6">
 <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
 <div>
 <label className="block text-sm font-medium text-ink-700 mb-2">
 Team
 </label>
 <ReactSelectDropdown
 value={{
 value: filters.team,
 label:
 filterOptions.teams.find((t) => t.value === filters.team)
 ?.label || "All Teams",
 }}
 onChange={(selected) =>
 handleFilterChange("team", selected?.value ?? "All")
 }
 options={filterOptions.teams}
 className="w-full"
 />
 </div>

 {(filters.team === "Districts" || filters.team === "District") && (
 <div>
 <label className="block text-sm font-medium text-ink-700 mb-2">
 District/Sub-team
 </label>
 <ReactSelectDropdown
 value={{
 value: filters.district_sub_team || "All",
 label: filters.district_sub_team || "All District/Sub-teams",
 }}
 onChange={(selected) =>
 handleFilterChange("district_sub_team", selected?.value ?? "All")
 }
 options={[
 { value: "All", label: "All District/Sub-teams" },
 { value: "Pastor Biola Cluster", label: "Pastor Biola Cluster" },
 { value: "Pastor Isaac Cluster", label: "Pastor Isaac Cluster" },
 ]}
 className="w-full"
 />
 </div>
 )}

 <div>
 <label className="block text-sm font-medium text-ink-700 mb-2">
 Department
 </label>
 <ReactSelectDropdown
 value={{
 value: filters.department,
 label:
 availableDepartments.find(
 (d) => d.value === filters.department
 )?.label || "All Departments",
 }}
 onChange={(selected) =>
 handleFilterChange("department", selected?.value ?? "All")
 }
 options={availableDepartments}
 className="w-full"
 />
 </div>

 <div>
 <label className="block text-sm font-medium text-ink-700 mb-2">
 Worker Status
 </label>
 <ReactSelectDropdown
 value={{
 value: filters.status || "All",
 label:
 filters.status === "ACTIVE"
 ? "Active"
 : filters.status === "PENDING_ADD"
 ? "Pending Add"
 : filters.status === "PENDING_DELETE"
 ? "Pending Delete"
 : "All Statuses",
 }}
 onChange={(selected) =>
 handleFilterChange("status", selected?.value ?? "All")
 }
 options={[
 { value: "All", label: "All Statuses" },
 { value: "ACTIVE", label: "Active" },
 { value: "PENDING_ADD", label: "Pending Add" },
 { value: "PENDING_DELETE", label: "Pending Delete" },
 ]}
 className="w-full"
 />
 </div>
 </div>

 <div className="flex justify-between items-center pt-4 border-t border-ink-200">
 <button
 onClick={clearAllFilters}
 className="text-sm text-brick hover:text-brick/80 font-medium"
 >
 Clear All Filters
 </button>

 <div className="flex space-x-3">
 <button
 onClick={closeFilterModal}
 className="px-4 py-2 border border-ink-300 rounded-md text-sm font-medium text-ink-700 bg-white hover:bg-cream focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-ink-900/10"
 >
 Cancel
 </button>
 <button
 onClick={applyFilters}
 className="px-4 py-2 border border-transparent rounded-md text-sm font-medium text-white bg-ink-900 hover:bg-ink-800 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-ink-900/10"
 >
 Apply Filters
 </button>
 </div>
 </div>
 </div>
 </GenericModal>
 </Layout>
 </div>
 );
}
