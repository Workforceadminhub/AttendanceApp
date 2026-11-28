import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getDepartmentByUser } from "../../utils/getDepartment";
import { useEffect, useMemo, useState } from "react";
import {
 // fetchAdminWorkers,
 fetchUnmarkedWorkers,
 removeWorker,
} from "../../services/workers";
import {
 DEFAULT_ATTENDANCE_OPTIONS,
 addAttendance,
 invalidateAttendanceQueries,
 isAbsentStatus,
} from "../../services/attendance";
import { useAttendanceOptions } from "../../hooks/useAttendanceQueries";
import { toast } from "react-toastify";
import { getNextSunday } from "../../utils/getDate";
import ReactSelectDropdown from "../ReactSelect";
import TableLoadingState from "../TableLoadingState";
import Layout from "../Layout";
import { getUserRole } from "../../utils/getUserRole";

import { switchOffAttendance } from "../../utils/switchOffAttendance";
import { useAdminSelectOptions } from "../../contexts/DepartmentsContext";
import { ADMIN_ENUMS } from "../../utils/enums";
import { formatDepartmentDisplayName } from "../../utils/routeObject";
import { checkAdminStatus } from "../../utils/checkAdminStatus";
import { DEBOUNCE_INTERVAL } from "../../utils/constants";
import debounce from "lodash/debounce";
import ViewHistoryButton from "../ViewHistoryButton";
import { TrashIcon } from "@heroicons/react/24/outline";
import Modal from "../Modal";

// Separate component for the attendance status + conditional absent reason dropdowns
const AttendanceDropdown = ({
 person,
 pendingEntry,
 disableForAdminRole,
 attendanceIsClosed,
 updateAttendance,
 updateAbsentReason,
 statusOptions,
 reasonOptions,
 reasonMissing,
 className,
}) => {
 const isLocked = Boolean(disableForAdminRole || person.attendance || attendanceIsClosed);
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

 const errorId = `unmarked-absent-reason-error-${person.id}`;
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
};

export default function UnmarkedAttendance() {
 const location = useLocation();
 const navigate = useNavigate();
 // const team = getDepartment(location.pathname);
 const [attendance, setAttendance] = useState([]);
 // Set while a delete request is in flight.
 const [isRemoving, setIsRemoving] = useState(false);
 const [attendanceLoading, setAttendanceLoading] = useState(false);
 const queryClient = useQueryClient();
 const dateForAttendance = getNextSunday();
 const [activeGroup, setActiveGroup] = useState("All");
 // Cached per group and Sunday; saving attendance refreshes it.
 const {
 data = [],
 isLoading: isListLoading,
 error: unmarkedError,
 refetch: refetchUnmarked,
 } = useQuery({
 queryKey: ["unmarkedWorkers", activeGroup, dateForAttendance],
 queryFn: () => fetchUnmarkedWorkers(activeGroup),
 });
 const isLoading = isListLoading || isRemoving;
 const team = getDepartmentByUser(location.pathname);
 const { isChurchAdmin: isChurchAdminRole, isSuperAdmin, isTeamAdmin, isSubTeamAdmin } = getUserRole();
 const isChurchAdmin = isChurchAdminRole || isSuperAdmin || team.department === ADMIN_ENUMS.ADMIN_DEPARTMENT;
 const canViewUnfilledDepartments =
 isChurchAdmin || isSuperAdmin || isTeamAdmin || isSubTeamAdmin;
 const isAdminMember = checkAdminStatus(location.pathname);
 const disableForAdminRole = isAdminMember && !isChurchAdmin;
 const optionsAdmin = useAdminSelectOptions(true, team);
 const [attendanceIsClosed, setAttendanceIsClosed] = useState(false);
 const [modalOpen, setModalOpen] = useState(false);
 const [workerId, setWorkerId] = useState(0);
 const [activeDelete, setActiveDelete] = useState(false);
 const [deleteData, setDeleteData] = useState({
 nameofrequester: "",
 reasonfordelete: "",
 roleofrequester: "",
 });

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

 const attendanceSummary = useMemo(() => {
 if (!Array.isArray(data)) {
 return { total: 0, present: 0, absent: 0, unfilled: 0 };
 }

 const overridesById = new Map(
 (attendance || []).map((item) => [item.workerid, item.attendance])
 );

 let present = 0;
 let absent = 0;
 let unfilled = 0;

 const presentLabels = new Set(["Present", "Online"]);

 data.forEach((person) => {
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
 }, [data, attendance]);

 const unfilledDepartments = useMemo(() => {
 if (!Array.isArray(data)) return [];

 const overridesById = new Map(
 (attendance || []).map((item) => [item.workerid, item.attendance])
 );

 const counts = new Map();

 data.forEach((person) => {
 const overrideStatus = overridesById.get(person.id);
 const rawStatus = overrideStatus || person.attendance || "";
 const status = (rawStatus || "").toString().trim();

 if (status) {
 // Only care about still-unfilled workers
 return;
 }

 const dept = person.department || "Unknown department";
 counts.set(dept, (counts.get(dept) || 0) + 1);
 });

 return Array.from(counts.entries())
 .map(([department, count]) => ({ department, count }))
 .sort((a, b) => {
 if (b.count !== a.count) return b.count - a.count;
 return a.department.localeCompare(b.department);
 });
 }, [data, attendance]);

 useEffect(() => {
 switchOffAttendance()
 .then((res) => setAttendanceIsClosed(res))
 .catch((err) => {/* Silent error handling */});
 }, []);

 useEffect(() => {
 if (unmarkedError) toast.error(`Error marking attendance: ${unmarkedError.message}`);
 }, [unmarkedError]);

 function updateOrAddWorker(array, newWorker) {
 // Find the index of an object with the same workerid
 const index = array.findIndex(
 (worker) => worker.workerid === newWorker.workerid
 );

 // Always return a new array so React sees a state change.
 if (index !== -1) {
 return array.map((worker, i) => (i === index ? newWorker : worker));
 }
 return [...array, newWorker];
 }

 const updateAttendance = (selected, person) => {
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
 };

 const updateAbsentReason = (selected, person) => {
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
 };

 const saveAttendance = async () => {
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

 setAttendanceLoading(true);
 const attendData = data.map((person) => {
 const pending = pendingByWorkerId.get(person.id);
 if (pending) return pending;
 return {
 attendance: "Absent",
 reason: "No particular reason",
 attendancedate: dateForAttendance,
 department: person.department,
 name: person.fullname,
 team: person.team,
 workerid: person.id,
 };
 });

 try {
 await addAttendance(attendData);
 setAttendance([]);
 setMissingReasonIds(new Set());
 // Refetches this list too (it is on screen).
 invalidateAttendanceQueries(queryClient);
 toast.success("Attendance added successfully");
 } catch (error) {
 toast.error(error?.message || "Failed to add attendance");
 } finally {
 setAttendanceLoading(false);
 }
 };

 const debouncedSetActiveGroup = useMemo(
 () => debounce((value) => setActiveGroup(value), DEBOUNCE_INTERVAL),
 []
 );
 useEffect(() => () => debouncedSetActiveGroup.cancel(), [debouncedSetActiveGroup]);

 const handleChange = (selected) => {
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
 refetchUnmarked();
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
 <div className="qc-eyebrow">Unmarked</div>
 <h1 className="mt-1 text-2xl sm:text-3xl font-medium text-ink-900 tracking-tight">
 {formatDepartmentDisplayName(team?.department) || "Department"}
 </h1>
 <p className="mt-1 text-sm text-ink-500">
 <span className="qc-num text-ink-700">{dateForAttendance}</span>{" "}
 ·{" "}
 {dateForAttendance?.includes("Sunday")
 ? "Sunday service"
 : "Midweek service"}
 </p>
 </div>
 {isAdminMember ? (
 <ViewHistoryButton
 label="View history"
 link={`/attendance/history/admin/${team.department}`}
 />
 ) : (
 <div>
 <button
 className="qc-btn-primary"
 onClick={() => {
 navigate("/new/worker");
 }}
 >
 Add New Worker
 </button>
 <button
 className="bg-brick px-4 text-white py-2 rounded-lg ml-3 text-xs"
 onClick={() => {
 setActiveDelete(!activeDelete);
 }}
 >
 {activeDelete
 ? "Complete Request"
 : "Request to Delete Workers"}
 </button>
 </div>
 )}
 </div>

 {/* Admin Controls */}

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

 {/* Table Section */}
 <div className="mt-6">
 {/* Attendance Summary Cards */}
 <dl className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6">
 <div className="overflow-hidden rounded-lg border bg-white px-4 py-5 shadow sm:p-6">
 <dt className="text-sm font-medium text-ink-500">Total</dt>
 <dd className="mt-1 text-2xl font-semibold text-ink-900">
 {attendanceSummary.total}
 </dd>
 </div>
 <div className="overflow-hidden rounded-lg border bg-white px-4 py-5 shadow sm:p-6">
 <dt className="text-sm font-medium text-ink-500">Present</dt>
 <dd className="mt-1 text-2xl font-semibold text-forest">
 {attendanceSummary.present}
 </dd>
 </div>
 <div className="overflow-hidden rounded-lg border bg-white px-4 py-5 shadow sm:p-6">
 <dt className="text-sm font-medium text-ink-500">Absent</dt>
 <dd className="mt-1 text-2xl font-semibold text-brick">
 {attendanceSummary.absent}
 </dd>
 </div>
 <div className="overflow-hidden rounded-lg border bg-white px-4 py-5 shadow sm:p-6">
 <dt className="text-sm font-medium text-ink-500">Unfilled</dt>
 <dd className="mt-1 text-2xl font-semibold text-mustard">
 {attendanceSummary.unfilled}
 </dd>
 </div>
 </dl>
 {canViewUnfilledDepartments && attendanceSummary.unfilled > 0 && unfilledDepartments.length > 0 && (
 <div className="mb-6 rounded-lg border border-mustard/30 bg-mustard/10 px-4 py-4">
 <h2 className="text-sm font-semibold text-mustard">
 Departments with unfilled attendance
 </h2>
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
 </div>
 )}
 {isLoading ? (
 <div className="overflow-x-auto">
 <table className="min-w-full divide-y divide-ink-300">
 <TableLoadingState length={5} />
 </table>
 </div>
 ) : (
 <div className="space-y-4">
 {/* Desktop Table */}
 <div className="hidden sm:block">
 <div className="overflow-x-auto">
 <table className="min-w-full divide-y divide-ink-300">
 <thead>
 <tr>
 <th className="py-3.5 pl-4 pr-3 text-left text-sm font-semibold text-ink-900 sm:pl-0">
 S/N
 </th>
 <th className="px-3 py-3.5 text-left text-sm font-semibold text-ink-900">
 Name
 </th>
 <th className="px-3 py-3.5 text-left text-sm font-semibold text-ink-900">
 Department
 </th>
 <th className="px-3 py-3.5 text-left text-sm font-semibold text-ink-900">
 Phone number
 </th>
 <th className="px-3 py-3.5 text-left text-sm font-semibold text-ink-900">
 Birthday
 </th>
 <th className="px-3 py-3.5 text-left text-sm font-semibold text-ink-900">
 Status
 </th>
 </tr>
 </thead>
 <tbody className="divide-y divide-ink-200">
 {data?.map((person, idx) => (
 <tr key={person.id}>
 <td className="whitespace-nowrap py-4 pl-4 pr-3 text-sm font-medium text-ink-900 sm:pl-0">
 {idx + 1}
 </td>
 <td className="whitespace-nowrap px-3 py-4 text-sm text-ink-500">
 {person.fullname}
 </td>
 <td className="whitespace-nowrap px-3 py-4 text-sm text-ink-500">
 {person.department}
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
 <AttendanceDropdown
 person={person}
 pendingEntry={pendingByWorkerId.get(person.id)}
 disableForAdminRole={disableForAdminRole}
 attendanceIsClosed={attendanceIsClosed}
 updateAttendance={updateAttendance}
 updateAbsentReason={updateAbsentReason}
 statusOptions={statusOptions}
 reasonOptions={reasonOptions}
 reasonMissing={missingReasonIds.has(person.id)}
 />
 </td>
 <td className="whitespace-nowrap px-3 py-4 text-sm text-ink-500">
 {activeDelete && (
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

 {/* Mobile Cards */}
 <div className="sm:hidden">
 <div className="space-y-4">
 {data?.map((person, idx) => (
 <div
 key={person.id}
 className="bg-white rounded-lg shadow p-4 space-y-3"
 >
 <div className="flex justify-between items-start">
 <div>
 <p className="font-medium text-ink-900">
 {person.fullname}
 </p>
 <p className="text-sm text-ink-500">
 {person.phonenumber
 ? person.phonenumber.startsWith("0")
 ? person.phonenumber
 : `0${person.phonenumber}`
 : ""}
 </p>
 </div>
 <span className="text-sm text-ink-500">
 #{idx + 1}
 </span>
 </div>
 <div className="text-sm text-ink-500">
 <p>Birthday: {person.birthdate}</p>
 </div>
 <div className="pt-2 flex space-x-3">
 <AttendanceDropdown
 person={person}
 pendingEntry={pendingByWorkerId.get(person.id)}
 disableForAdminRole={disableForAdminRole}
 attendanceIsClosed={attendanceIsClosed}
 updateAttendance={updateAttendance}
 updateAbsentReason={updateAbsentReason}
 statusOptions={statusOptions}
 reasonOptions={reasonOptions}
 reasonMissing={missingReasonIds.has(person.id)}
 className="w-full"
 />
 {activeDelete && (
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
 </div>
 )}

 {/* Save Button */}
 {!isAdminMember && (
 <div className="mt-6 flex flex-col items-end gap-2">
 {hasMissingAbsentReason && (
 <p role="status" className="text-xs text-brick">
 {absentWithoutReasonCount === 1
 ? "Select a reason for the absent worker before saving."
 : `Select a reason for all ${absentWithoutReasonCount} absent workers before saving.`}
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
 {attendanceLoading ? "Marking..." : "Mark Absent"}
 </button>
 </div>
 )}
 </div>
 </div>
 </Layout>
 </div>
 );
}
