// import { useNavigate } from "react-router-dom";
import { useLocation } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { getNextSunday } from "../../../utils/getDate";
import { getDepartmentByUser } from "../../../utils/getDepartment";
import { checkAdminStatus } from "../../../utils/checkAdminStatus";
import { filterPermissionsByTeam, formatDepartmentDisplayName } from "../../../utils/routeObject";
import { useAdminSelectOptions } from "../../../contexts/DepartmentsContext";
import { fetchAdminWorkersPage, fetchWorkers } from "../../../services/workers";
import { getUser } from "../../../utils/getUser";
import { expandPermissions } from "../../../utils/expandPermissions";
import { switchOffAttendance } from "../../../utils/switchOffAttendance";
import { addAttendance } from "../../../services/attendance";
import { getUserRole, filterTeamFromPermissions } from "../../../utils/getUserRole";
import Layout from "../../Layout";
import ReactSelectDropdown, { ATTENDANCE_COLORS } from "../../ReactSelect";
import TableLoadingState from "../../TableLoadingState";
import { useHistoryOptions } from "../../../hooks/useAttendanceQueries";
import debounce from "lodash/debounce";
import { DEBOUNCE_INTERVAL } from "../../../utils/constants";
import ViewHistoryButton from "../../ViewHistoryButton";
import { ArrowUpIcon, ArrowDownIcon } from "@heroicons/react/24/outline";

const PAGE_SIZE = 100;

export default function DepartmentAttendanceHistory() {
  const location = useLocation();
  // const team = getDepartment(location.pathname);
  const [attendance] = useState([]);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const dateForAttendance = getNextSunday();
  const [refresh, setRefresh] = useState("");
  const [activeGroup, setActiveGroup] = useState("All");
  const [activeHistory, setActiveHistory] = useState(dateForAttendance);
  const team = getDepartmentByUser(location.pathname);
  const { isChurchAdmin, isSuperAdmin } = getUserRole();
  const isAdminMember = checkAdminStatus(location.pathname);
  const authUser = useMemo(() => getUser(), []);
  const optionsAdmin = useAdminSelectOptions(isChurchAdmin, team, authUser);
  const [attendanceIsClosed, setAttendanceIsClosed] = useState(false);
  // Admin routes page on the server; one request per visible page.
  const [currentPage, setCurrentPage] = useState(1);
  const [sortConfig, setSortConfig] = useState({
    key: null,
    direction: "asc", // 'asc' or 'desc'
  });

  const getSortableValue = (person, key) => {
    switch (key) {
      case "id":
        return person.id ?? "";
      case "name":
        return person.fullname ?? "";
      case "phonenumber":
        return person.phonenumber ?? "";
      case "birthdate":
        return person.birthdate ?? "";
      default:
        return person[key];
    }
  };

  const sortedData = useMemo(() => {
    const items = Array.isArray(data) ? [...data] : [];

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
  }, [data, sortConfig]);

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

  // Admin routes page on the server. Cached per history date, group and page,
  // so going back to a date or page already viewed is instant.
  const permissions = useMemo(() => expandPermissions(authUser), [authUser]);
  const adminScope = useMemo(() => {
    const basePermissions = filterTeamFromPermissions(permissions, authUser?.team);
    const isTeamFilter =
      (isChurchAdmin || isSuperAdmin) && activeGroup && activeGroup !== "All";

    let apiActiveGroup = activeGroup;
    let permissionsForApi = basePermissions;

    if (isTeamFilter) {
      const teamScoped = filterPermissionsByTeam(basePermissions, activeGroup);
      apiActiveGroup = "All";
      if (Array.isArray(teamScoped) && teamScoped.length > 0) {
        permissionsForApi = teamScoped;
      }
    }

    // The API filters on `team`; the scoped permissions list is ignored for admins.
    const apiTeam = isTeamFilter ? activeGroup : team.team;
    return { apiTeam, apiActiveGroup, permissionsForApi };
  }, [permissions, authUser, isChurchAdmin, isSuperAdmin, activeGroup, team.team]);

  const {
    data: tableData,
    isLoading: isFirstLoad,
    isPlaceholderData,
    error: tableError,
  } = useQuery({
    queryKey: isAdminMember
      ? [
          "attendanceHistoryTable",
          "admin",
          adminScope.apiTeam,
          adminScope.apiActiveGroup,
          activeHistory,
          currentPage,
          adminScope.permissionsForApi.join(","),
          refresh,
        ]
      : ["attendanceHistoryTable", "user", team.department, activeHistory, permissions.join(","), refresh],
    queryFn: async () => {
      if (isAdminMember) {
        const { data: rows, pagination } = await fetchAdminWorkersPage(
          adminScope.apiTeam,
          adminScope.apiActiveGroup,
          activeHistory,
          adminScope.permissionsForApi,
          { page: currentPage, limit: PAGE_SIZE }
        );
        return { rows, pagination: { total: pagination.total, totalPages: pagination.totalPages } };
      }
      return { rows: await fetchWorkers(team.department, activeHistory, permissions, ""), pagination: null };
    },
    // Keep the previous pagination while the next page loads; the table still
    // shows its loading state until the new rows arrive.
    placeholderData: (prev) => prev,
  });
  const data = tableData?.rows ?? [];
  const serverPagination = tableData?.pagination ?? { total: 0, totalPages: 1 };
  const isLoading = isFirstLoad || isPlaceholderData;
  const { data: historyOptions = [] } = useHistoryOptions();

  useEffect(() => {
    if (tableError) toast.error(`Error marking attendance: ${tableError.message}`);
  }, [tableError]);

  useEffect(() => {
    switchOffAttendance()
      .then((res) => setAttendanceIsClosed(res))
      .catch((err) => {/* Silent error handling */});
  }, []);

  const saveAttendance = async () => {
    setAttendanceLoading(true);
    try {
      await addAttendance(attendance);
      setRefresh("added");
      toast.success("Attendance added successfully");
    } catch (error) {
      toast.error(error?.message || "Failed to add attendance");
    } finally {
      setAttendanceLoading(false);
    }
  };

  // Memoized so the debounce survives re-renders; a new one per render
  // never delays anything.
  const debouncedSetActiveGroup = useMemo(
    () => debounce((value) => setActiveGroup(value), DEBOUNCE_INTERVAL),
    []
  );

  const handleChange = (selected) => {
    setCurrentPage(1);
    debouncedSetActiveGroup(selected?.value);
  };

  const debouncedSetActiveHistory = useMemo(
    () => debounce((value) => setActiveHistory(value), DEBOUNCE_INTERVAL),
    []
  );

  const handleHistoryChange = (selected) => {
    setCurrentPage(1);
    debouncedSetActiveHistory(selected?.value);
  };

  const totalPages = Math.max(1, serverPagination.totalPages);
  const currentPageSafe = Math.min(currentPage, totalPages);
  const pageStartIndex = (currentPageSafe - 1) * PAGE_SIZE;

  if (!isAdminMember) {
    return <div>Unathorized</div>;
  }

  return (
    <div className="min-h-screen bg-cream">
      <Layout>
        <div>
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
            <div className="min-w-0">
              <div className="qc-eyebrow">History · Attendance</div>
              <h1 className="mt-1 text-2xl sm:text-3xl font-medium text-ink-900 tracking-tight break-words">
                {formatDepartmentDisplayName(team?.department) || "Department"}
              </h1>
              <p className="mt-1 text-sm text-ink-500 break-words">
                <span className="qc-num text-ink-700">{dateForAttendance}</span>{" "}
                ·{" "}
                {dateForAttendance?.includes("Sunday")
                  ? "Sunday service"
                  : "Midweek service"}
              </p>
            </div>
            <ViewHistoryButton label="← Back to attendance" link={-1} />
          </div>
          {isAdminMember && (
            <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:gap-x-2">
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
                className="w-full min-w-0 sm:flex-1 sm:min-w-[200px]"
              />
              <ReactSelectDropdown
                title={"Select Sunday"}
                defaultValue={{
                  value: dateForAttendance,
                  label: dateForAttendance,
                }}
                onChange={handleHistoryChange}
                options={[...historyOptions]}
                className="w-full min-w-0 sm:flex-1 sm:min-w-[200px]"
              />
            </div>
          )}
          <div className="mt-8 flow-root">
            <div className="-mx-4 -my-2 overflow-x-auto sm:-mx-6 lg:-mx-8">
              <div className="inline-block min-w-full py-2 align-middle sm:px-6 lg:px-8">
                <table className="min-w-full divide-y divide-ink-300">
                  <thead>
                    <tr>
                      <th
                        scope="col"
                        className="py-3.5 pl-4 pr-3 text-left text-sm font-semibold text-ink-900 sm:pl-0"
                      >
                        S/N
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-3.5 text-left text-sm font-semibold text-ink-900"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort("name")}
                          className="flex items-center hover:text-ink-700"
                        >
                          <span>Name</span>
                          {getSortIcon("name")}
                        </button>
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-3.5 text-left text-sm font-semibold text-ink-900"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort("phonenumber")}
                          className="flex items-center hover:text-ink-700"
                        >
                          <span>Phone number</span>
                          {getSortIcon("phonenumber")}
                        </button>
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-3.5 text-left text-sm font-semibold text-ink-900"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort("birthdate")}
                          className="flex items-center hover:text-ink-700"
                        >
                          <span>Birthday</span>
                          {getSortIcon("birthdate")}
                        </button>
                      </th>

                      <th
                        scope="col"
                        className="px-3 py-3.5 text-left text-sm font-semibold text-ink-900"
                      >
                        Status
                      </th>
                    </tr>
                  </thead>
                  {isLoading ? (
                    <TableLoadingState length={5} />
                  ) : (
                    <tbody className="divide-y divide-ink-200 h-full">
                      {sortedData?.map((person, idx) => (
                        <tr key={person.id}>
                          <td className="whitespace-nowrap py-4 pl-4 pr-3 text-sm font-medium text-ink-900 sm:pl-0">
                            {pageStartIndex + idx + 1}
                          </td>
                          <td className="whitespace-nowrap px-3 py-4 text-sm text-ink-500">
                            {person.fullname}
                          </td>
                          <td className="whitespace-nowrap px-3 py-4 text-sm text-ink-500">
                            {person.phonenumber
                              ? person.phonenumber.startsWith("0")
                                ? person.phonenumber
                                : `0${person.phonenumber}`
                              : ""}
                          </td>
                          <td className="whitespace-nowrap px-3 py-4 text-sm text-ink-500">
                            {person.birthdate}
                          </td>

                          <td className="whitespace-nowrap px-3 py-4 text-sm text-ink-500">
                            {/* Read-only here, so a coloured label instead of a
                                disabled react-select per row (up to 100). */}
                            <div className="w-56 pr-4">
                              {person?.attendance ? (
                                <div className="flex flex-col items-start gap-1">
                                  <span
                                    className="inline-flex rounded-lg px-2 py-1 text-sm text-ink-900"
                                    style={{ backgroundColor: ATTENDANCE_COLORS[person.attendance] }}
                                  >
                                    {person.attendance}
                                  </span>
                                  {person.reason && (
                                    <span className="text-xs text-ink-500 whitespace-normal">
                                      {person.reason}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                "-"
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  )}
                </table>
                {totalPages > 1 && (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                    <p className="text-sm text-ink-600">
                      {`Showing ${pageStartIndex + 1}-${Math.min(
                        pageStartIndex + PAGE_SIZE,
                        serverPagination.total
                      )} of ${serverPagination.total} workers`}
                    </p>
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                        disabled={currentPageSafe === 1 || isLoading}
                        className="px-3 py-1.5 rounded-md border border-ink-300 text-sm text-ink-700 bg-white enabled:hover:bg-cream disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Previous
                      </button>
                      <span className="text-sm text-ink-700">
                        Page {currentPageSafe} of {totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                        disabled={currentPageSafe === totalPages || isLoading}
                        className="px-3 py-1.5 rounded-md border border-ink-300 text-sm text-ink-700 bg-white enabled:hover:bg-cream disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
                <button
                  className={`bg-ink-900 text-white p-1.5 ml-[85%] rounded-lg ${
                    attendanceLoading && "cursor-not-allowed"
                  }`}
                  onClick={saveAttendance}
                  disabled={attendanceLoading}
                >
                  {attendanceLoading ? "Saving..." : "Save attendance"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </Layout>
    </div>
  );
}
