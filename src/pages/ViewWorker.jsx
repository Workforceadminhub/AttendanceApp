import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate, useNavigate, useParams, useLocation } from "react-router-dom";
import WorkerRolesCard from "../components/Workers/WorkerRolesCard";
import Layout from "../components/Layout";
import LoadingState from "../components/LoadingState";
import { toast } from "react-toastify";
import {
 normalizeWorkerRole,
 filterDepartmentsForDistrictSubTeam,
} from "../utils/teams";
import BirthDatePicker from "../components/BirthDatePicker";
import { getUserRole } from "../utils/getUserRole";
import { getDepartmentRoute, getEffectiveRouteList, getPostLoginPath } from "../utils/routeObject";
import { resolveWorkerForEditing } from "../services/workerEditAccess";
import { fetchTeamsAndDepartmentsForFilter } from "../services/departments";
import apiRequest from "../utils/apiClient";
import {
 fetchWorkerTrainings,
 fetchWorkerTrainingMetrics,
} from "../services/hub/trainings";

const isDistrictsTeam = (team) =>
 team === "Districts" || team === "District";

export default function ViewWorker() {
 const navigate = useNavigate();
 const { workerId } = useParams();
 const location = useLocation();
 const [worker, setWorker] = useState(null);
 const [fetchError, setFetchError] = useState(null);
 const [retryKey, setRetryKey] = useState(0);
 const [isLoading, setIsLoading] = useState(true);
 const [isSaving, setIsSaving] = useState(false);
 const [editedWorker, setEditedWorker] = useState({});
 const [hasChanges, setHasChanges] = useState(false);
 const [filterData, setFilterData] = useState({
 teams: [],
 departments: [],
 departmentsByTeam: {},
 });
 const [teamOptions, setTeamOptions] = useState([]);
 const [departmentOptions, setDepartmentOptions] = useState([]);

 const { isSuperAdmin, isChurchAdmin, isHOD, isTeamAdmin, isSubTeamAdmin, user: authUser } = getUserRole();

 // Check if user can edit workers (Super Admin, Church Admin, HOD, Team Admin, Sub Team Admin)
 const canEditWorkers = Boolean(
 isSuperAdmin || isChurchAdmin || isHOD || isTeamAdmin || isSubTeamAdmin
 );

 const resolvedWorkerId = worker?.id ?? worker?.worker_id ?? worker?.workerId ?? worker?.workerid;
 const workerAccessVerified = Boolean(
 worker && resolvedWorkerId !== undefined && String(resolvedWorkerId) === String(workerId)
 );

 const {
 data: trainingData,
 isLoading: trainingsLoading,
 error: trainingsError,
 refetch: refetchTrainings,
 } = useQuery({
 queryKey: ["hub-worker-trainings", workerId],
 queryFn: () => fetchWorkerTrainings(workerId),
 enabled: Boolean(workerId && canEditWorkers && workerAccessVerified),
 });
 const {
 data: trainingMetricsData,
 isLoading: trainingMetricsLoading,
 error: trainingMetricsError,
 refetch: refetchTrainingMetrics,
 } = useQuery({
 queryKey: ["hub-worker-training-metrics", workerId],
 queryFn: () => fetchWorkerTrainingMetrics(workerId),
 enabled: Boolean(workerId && canEditWorkers && workerAccessVerified),
 });

 const trainingPayload = trainingData?.data ?? trainingData;
 const workerTrainings = Array.isArray(trainingPayload)
 ? trainingPayload
 : trainingPayload?.trainings ?? [];
 const trainingMetricsPayload = trainingMetricsData?.data ?? trainingMetricsData ?? {};
 const trainingMetrics = trainingMetricsPayload.metrics ?? trainingMetricsPayload;
 const metricValue = (value, fallback) =>
 trainingMetricsLoading ? "…" : trainingMetricsError ? "-" : value ?? fallback;

 useEffect(() => {
 if (!canEditWorkers) {
 toast.error("Access denied. You do not have permission to edit workers.");
 navigate(getPostLoginPath(authUser), { replace: true });
 return;
 }
 }, [canEditWorkers, navigate, authUser]);

 useEffect(() => {
 if (!canEditWorkers) return undefined;
 let mounted = true;
 fetchTeamsAndDepartmentsForFilter().then((data) => {
 if (!mounted) return;
 setFilterData(data);
  const teams = (data.teams || []).filter((t) => {
    const norm = String(t?.value || t?.label || t || "").trim().toLowerCase();
    return norm !== "all" && norm !== "gbagada campus" && norm !== "gbagada";
  });
 if (teams.length) setTeamOptions(teams);
 }).catch(() => {});
 return () => {
 mounted = false;
 };
 }, [canEditWorkers]);

 useEffect(() => {
 const team = editedWorker.team;
 if (!team) {
 setDepartmentOptions([]);
 return;
 }
 const depts =
 filterData.departmentsByTeam?.[team] ||
 filterData.departmentsByTeam?.[team === "Districts" ? "District" : team] ||
 [];
 let source = depts;
 if (!source.length) {
 source = getEffectiveRouteList()
 .filter(
 (r) =>
 r.team === team ||
 (team === "Districts" && r.team === "District") ||
 (team === "District" && r.team === "Districts")
 )
 .map((r) => r.department)
 .filter(Boolean);
 }
 const filtered = filterDepartmentsForDistrictSubTeam(
 source,
 team,
 editedWorker.district_sub_team
 );
 let options = filtered;
 if (editedWorker.department && !filtered.includes(editedWorker.department)) {
   options = [editedWorker.department, ...filtered];
 }
 setDepartmentOptions(options.map((d) => ({ value: d, label: d })));
 }, [editedWorker.team, editedWorker.district_sub_team, editedWorker.department, filterData]);

 // Fetch worker details
 useEffect(() => {
 // Set by cleanup, so a slow response for a previous worker is dropped
 // instead of overwriting the one now on screen.
 let cancelled = false;
 const fetchWorkerDetails = async () => {
 setIsLoading(true);
 setWorker(null);
 setFetchError(null);
 try {
 const responseData = await apiRequest(
 "GET",
 `/api/super/admin/${workerId}/workers/details`
 );

 // Handle different possible response structures
 if (cancelled || !responseData) return;
 let workerData = responseData;
 if (responseData.data) {
 workerData = responseData.data;
 } else if (responseData.worker) {
 workerData = responseData.worker;
 }

    // Reconcile inconsistent details/roster placement by worker ID using API data.
    workerData = await resolveWorkerForEditing(workerData);
    if (cancelled) return;
    if (!workerData) {
      toast.error("Access denied. This worker is not in a department you manage.");
      navigate(getHODCancelPath());
      return;
    }

    const cluster = workerData.cluster || workerData.district_sub_team || "";
    workerData.cluster = cluster;
    workerData.district_sub_team = cluster;

    setWorker(workerData);
    setEditedWorker(workerData);
  } catch (error) {
    if (!cancelled) {
      const status = error?.status ?? null;
      const message = error?.message || "";
      setFetchError({ status, message });
      toast.error(
        status === 403
          ? message || "You don't have permission to view this worker."
          : message || "Failed to fetch worker details"
      );
    }
  } finally {
    if (!cancelled) setIsLoading(false);
  }
};

  if (workerId && canEditWorkers) {
    fetchWorkerDetails();
  }
  return () => {
    cancelled = true;
  };
}, [workerId, navigate, canEditWorkers, retryKey]);

const getHODCancelPath = () => {
  const { isSuperAdmin, isChurchAdmin, user } = getUserRole();
  if (!user) return "/login";
  if (isChurchAdmin) return "/church-admin/workers";
  if (isSuperAdmin) return "/workers/super-admin";
  const route = getDepartmentRoute(user.department);
  return `/department/${route || encodeURIComponent(user.department)}/workers`;
};

 const handleCancel = () => {
 // Check if user came from a specific page
 const urlParams = new URLSearchParams(location.search);
 const from = urlParams.get("from");

 if (from === "pending-workers") {
 const returnTo = urlParams.get("returnTo");
 navigate(returnTo?.startsWith("/pending-workers?") ? returnTo : "/pending-workers");
 return;
 }

 if (from === "all-workers") {
 navigate("/workers/super-admin");
 return;
 }

 if (from === "team-mismatch") {
 navigate("/team-mismatch");
 return;
 }

 if (from === "pastoral-fix") {
 navigate("/pastoral-fix");
 return;
 }

 if (from?.startsWith("department:")) {
 const returnTo = urlParams.get("returnTo");
 if (returnTo && /^\/department\/[^/]+\/workers(?:\?|$)/.test(returnTo)) {
 navigate(returnTo, { state: { refresh: true } });
 return;
 }
 const dept = decodeURIComponent(from.replace("department:", ""));
 const route = getDepartmentRoute(dept);
 navigate(`/department/${route || encodeURIComponent(dept)}/workers`, {
 state: { refresh: true },
 });
 return;
 }

 navigate(getHODCancelPath(), { state: { refresh: true } });
 };

 const handleSave = async () => {
 // Validate required fields (relaxed for Super Admin: only basic identity and placement)
  if (
    !editedWorker.firstname ||
    !editedWorker.lastname ||
    !editedWorker.department ||
    !editedWorker.team
  ) {
    toast.error(
      "Please fill in all required fields (First Name, Last Name, Department, Team)"
    );
    return;
  }
  if (editedWorker.phonenumber && !/^\d{11}$/.test(String(editedWorker.phonenumber).trim())) {
    toast.error("Phone number must be exactly 11 digits.");
    return;
  }

 // Find only the fields that have changed
 const changedFields = {};
 const fieldsToCheck = [
 'firstname', 'lastname', 'othername', 'fullname', 'fullnamereverse', 'email', 'phonenumber',
 'maritalstatus', 'department', 'team', 'district_sub_team', 'cluster', 'workerrole', 'birthdate',
 'agerange', 'gender', 'address', 'occupation', 'employment'
 ];

 fieldsToCheck.forEach(field => {
 if (editedWorker[field] !== worker[field]) {
 changedFields[field] = editedWorker[field];
 }
 });

 // If no fields have changed, show message and return
 if (Object.keys(changedFields).length === 0) {
 toast.info("No changes detected");
 return;
 }

 setIsSaving(true);
 try {
 const fieldsToSend = { ...changedFields };
 if (fieldsToSend.workerrole !== undefined) {
 fieldsToSend.workerrole = normalizeWorkerRole(fieldsToSend.workerrole);
 }
 if (fieldsToSend.cluster !== undefined || fieldsToSend.district_sub_team !== undefined) {
 const clusterVal = (fieldsToSend.cluster || fieldsToSend.district_sub_team || "").trim();
 if (clusterVal) {
 fieldsToSend.cluster = clusterVal;
 fieldsToSend.district_sub_team = clusterVal;
 } else {
 delete fieldsToSend.cluster;
 delete fieldsToSend.district_sub_team;
 }
 }

 await apiRequest("PUT", "/api/super/admin/workers", {
 id: parseInt(workerId),
 ...fieldsToSend,
 });

 toast.success("Worker updated successfully");
 setWorker(editedWorker);
 setHasChanges(false);
 } catch (error) {
 toast.error("Failed to update worker");
 } finally {
 setIsSaving(false);
 }
 };

 const checkForChanges = (newEditedWorker) => {
 if (!worker) return false;
 
 const fieldsToCheck = [
 'firstname', 'lastname', 'othername', 'fullname', 'fullnamereverse', 'email', 'phonenumber',
 'maritalstatus', 'department', 'team', 'district_sub_team', 'cluster', 'workerrole', 'birthdate',
 'agerange', 'gender', 'address', 'occupation', 'employment'
 ];

 return fieldsToCheck.some(field => {
 return newEditedWorker[field] !== worker[field];
 });
 };

 const handleInputChange = (field, value) => {
 const newEditedWorker = {
 ...editedWorker,
 [field]: value,
 };

 if (field === "district_sub_team" || field === "cluster") {
 newEditedWorker.district_sub_team = value;
 newEditedWorker.cluster = value;
 }

 if (field === "team") {
 if (!isDistrictsTeam(value)) {
 newEditedWorker.district_sub_team = "";
 newEditedWorker.cluster = "";
 }
 newEditedWorker.department = "";
 }

 if (field === "district_sub_team") {
 newEditedWorker.department = "";
 }

 setEditedWorker(newEditedWorker);
 setHasChanges(checkForChanges(newEditedWorker));
 };


  if (!canEditWorkers) {
    return <Navigate to={getPostLoginPath(authUser)} replace />;
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-cream">
        <Layout>
          <div className="max-w-4xl mx-auto py-6">
            <LoadingState />
          </div>
        </Layout>
      </div>
    );
  }

 if (!worker) {
 const isForbidden = fetchError?.status === 403;
 const isServerOrNetworkError = Boolean(fetchError && fetchError.status !== 404 && !isForbidden);
 const eyebrow = isForbidden
 ? "403"
 : isServerOrNetworkError
 ? fetchError.status
 ? String(fetchError.status)
 : "Error"
 : "404";
 const heading = isForbidden
 ? "Access denied"
 : isServerOrNetworkError
 ? "Unable to load worker"
 : "Worker not found";
 const description = isForbidden
 ? fetchError.message || "You don’t have permission to view or edit this worker."
 : isServerOrNetworkError
 ? fetchError.message || "Something went wrong while loading this worker's details. Please try again."
 : "The worker you’re looking for doesn’t exist or has been removed.";

 return (
 <div className="min-h-screen bg-cream">
 <Layout>
 <div className="max-w-md mx-auto qc-card p-8 text-center mt-12">
 <div className="qc-eyebrow text-ink-500">{eyebrow}</div>
 <h1 className="mt-2 text-xl font-medium text-ink-900">
 {heading}
 </h1>
 <p className="mt-1 text-sm text-ink-500">
 {description}
 </p>
 <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
 {isServerOrNetworkError && (
 <button
 type="button"
 onClick={() => setRetryKey((prev) => prev + 1)}
 className="qc-btn-primary"
 >
 Try again
 </button>
 )}
 <button
 type="button"
 onClick={handleCancel}
 className={isServerOrNetworkError ? "qc-btn-secondary" : "qc-btn-primary"}
 >
 ← Back to workers
 </button>
 </div>
 </div>
 </Layout>
 </div>
 );
 }

 return (
 <div className="min-h-screen bg-cream">
 <Layout>
 <div className="max-w-4xl mx-auto">
 <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
 <div>
 <div className="qc-eyebrow">Worker</div>
 <h1 className="mt-1 text-2xl sm:text-3xl font-medium text-ink-900 tracking-tight">
 Edit worker
 </h1>
 <p className="mt-1 text-sm text-ink-500">
 Update profile and assignment.
 </p>
 </div>
 <button
 type="button"
 onClick={handleCancel}
 className="qc-btn-secondary self-start sm:self-auto"
 >
 ← Back
 </button>
 </div>

 <div className="qc-card p-6">
 <div className="space-y-6">
 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 {/* First Name */}
 <div>
 <label htmlFor="worker-firstname" className="block text-sm font-medium text-ink-700 mb-2">
 First Name <span className="text-brick">*</span>
 </label>
 <input
 id="worker-firstname"
 type="text"
 value={editedWorker.firstname || editedWorker.first_name || ""}
 onChange={(e) => handleInputChange("firstname", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 />
 </div>

 {/* Last Name */}
 <div>
 <label htmlFor="worker-lastname" className="block text-sm font-medium text-ink-700 mb-2">
 Last Name <span className="text-brick">*</span>
 </label>
 <input
 id="worker-lastname"
 type="text"
 value={editedWorker.lastname || editedWorker.last_name || ""}
 onChange={(e) => handleInputChange("lastname", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 />
 </div>

 {/* Other Name */}
 <div>
 <label htmlFor="worker-othername" className="block text-sm font-medium text-ink-700 mb-2">
 Other Name
 </label>
 <input
 id="worker-othername"
 type="text"
 value={editedWorker.othername || ""}
 onChange={(e) => handleInputChange("othername", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 />
 </div>

 {/* Full Name */}
 <div>
 <label htmlFor="worker-fullname" className="block text-sm font-medium text-ink-700 mb-2">
 Full Name
 </label>
 <input
 id="worker-fullname"
 type="text"
 value={editedWorker.fullname || ""}
 onChange={(e) => handleInputChange("fullname", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 />
 </div>

 {/* Full Name Reverse */}
 <div>
 <label htmlFor="worker-fullnamereverse" className="block text-sm font-medium text-ink-700 mb-2">
 Full Name Reverse
 </label>
 <input
 id="worker-fullnamereverse"
 type="text"
 value={editedWorker.fullnamereverse || ""}
 onChange={(e) => handleInputChange("fullnamereverse", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 />
 </div>

 {/* Gender */}
 <div>
 <label htmlFor="worker-gender" className="block text-sm font-medium text-ink-700 mb-2">
 Gender <span className="text-brick">*</span>
 </label>
 <select
 id="worker-gender"
 value={editedWorker.gender || ""}
 onChange={(e) => handleInputChange("gender", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 >
 <option value="">Select Gender</option>
 <option value="Female">Female</option>
 <option value="Male">Male</option>
 </select>
 </div>

 {/* Phone Number */}
 <div>
 <label htmlFor="worker-phonenumber" className="block text-sm font-medium text-ink-700 mb-2">
 Phone Number <span className="text-brick">*</span>
 </label>
 <input
 id="worker-phonenumber"
 type="tel"
 value={editedWorker.phonenumber || editedWorker.phone_number || editedWorker.phone || ""}
 onChange={(e) => handleInputChange("phonenumber", e.target.value.replace(/\D/g, "").slice(0, 11))}
 maxLength={11}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 placeholder="11 digits"
 />
 </div>

 {/* Email */}
 <div>
 <label htmlFor="worker-email" className="block text-sm font-medium text-ink-700 mb-2">
 Email Address <span className="text-brick">*</span>
 </label>
 <input
 id="worker-email"
 type="email"
 value={editedWorker.email || editedWorker.email_address || ""}
 onChange={(e) => handleInputChange("email", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 />
 </div>

 {/* Team */}
 <div>
 <label htmlFor="worker-team" className="block text-sm font-medium text-ink-700 mb-2">
 Team <span className="text-brick">*</span>
 </label>
 <select
 id="worker-team"
 value={editedWorker.team || ""}
 onChange={(e) => handleInputChange("team", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 >
 <option value="">Select Team</option>
 {teamOptions.map((team) => (
 <option key={team.value} value={team.value}>
 {team.label}
 </option>
 ))}
 </select>
 </div>

 {/* District/Sub-team - optional before Department when Districts */}
 {(editedWorker.team === "Districts" || editedWorker.team === "District") && (
 <div>
 <label htmlFor="worker-district_sub_team" className="block text-sm font-medium text-ink-700 mb-2">
 District/Sub-team (Optional)
 </label>
 <select
 id="worker-district_sub_team"
 value={editedWorker.district_sub_team || editedWorker.cluster || ""}
 onChange={(e) => handleInputChange("district_sub_team", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 >
 <option value="">Select District/Sub-team</option>
 <option value="Pastor Biola Cluster">Pastor Biola Cluster</option>
 <option value="Pastor Isaac Cluster">Pastor Isaac Cluster</option>
 </select>
 </div>
 )}

 {/* Department */}
 <div>
 <label htmlFor="worker-department" className="block text-sm font-medium text-ink-700 mb-2">
 Department <span className="text-brick">*</span>
 </label>
 <select
 id="worker-department"
 value={editedWorker.department || ""}
 onChange={(e) => handleInputChange("department", e.target.value)}
 disabled={!editedWorker.team}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10 disabled:cursor-not-allowed disabled:bg-ink-100"
 >
 <option value="">
 {!editedWorker.team ? "Select a team first" : "Select Department"}
 </option>
 {departmentOptions.map((dept) => (
 <option key={dept.value} value={dept.value}>
 {dept.label}
 </option>
 ))}
 {editedWorker.department &&
 !departmentOptions.some((d) => d.value === editedWorker.department) && (
 <option value={editedWorker.department}>{editedWorker.department}</option>
 )}
 </select>
 </div>

 {/* Worker Role */}
 <div>
 <label htmlFor="worker-workerrole" className="block text-sm font-medium text-ink-700 mb-2">
 Worker Role <span className="text-brick">*</span>
 </label>
 <select
 id="worker-workerrole"
 value={editedWorker.workerrole || ""}
 onChange={(e) => handleInputChange("workerrole", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 >
 <option value="">Select Worker Role</option>
 <option value="Worker">Worker</option>
 <option value="Assistant Small Group Leader">Assistant Small Group Leader</option>
 <option value="Small Group Leader">Small Group Leader</option>
 <option value="E-Group Leader">E-Group Leader</option>
 <option value="Assistant Cell Leader">Assistant Cell Leader</option>
 <option value="Cell Leader">Cell Leader</option>
 <option value="Interest Group Leader">Interest Group Leader</option>
 <option value="Assistant HOD">Assistant HOD</option>
 <option value="Zonal Leader">Zonal Leader</option>
 <option value="Admin">Admin</option>
 <option value="District Leader">District Leader</option>
 <option value="HOD">HOD</option>
 <option value="Assistant Sub Team Head">Assistant Sub Team Head</option>
 <option value="Sub Team Head">Sub Team Head</option>
 <option value="Assistant Community Leader">Assistant Community Leader</option>
 <option value="Community Leader">Community Leader</option>
 <option value="Pastoral Leader">Pastoral Leader</option>
 <option value="Directional Leader">Directional Leader</option>
 </select>
 </div>

 {/* Birth Date */}
 <div>
 <label htmlFor="worker-birthdate" className="block text-sm font-medium text-ink-700 mb-2">
 Birth Date <span className="text-brick">*</span>
 </label>
 <BirthDatePicker
 id="worker-birthdate"
 value={editedWorker.birthdate || ""}
 onChange={(value) => handleInputChange("birthdate", value)}
 placeholder="Select birth date (e.g. 12th January)"
 />
 </div>

 {/* Marital Status */}
 <div>
 <label htmlFor="worker-maritalstatus" className="block text-sm font-medium text-ink-700 mb-2">
 Marital Status <span className="text-brick">*</span>
 </label>
 <select
 id="worker-maritalstatus"
 value={editedWorker.maritalstatus || ""}
 onChange={(e) => handleInputChange("maritalstatus", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 >
 <option value="">Select Marital Status</option>
 <option value="Single">Single</option>
 <option value="Married">Married</option>
 <option value="Widow">Widow</option>
 <option value="Divorced">Divorced</option>
 <option value="Separated">Separated</option>
 </select>
 </div>

 {/* Age Range */}
 <div>
 <label htmlFor="worker-agerange" className="block text-sm font-medium text-ink-700 mb-2">
 Age Range <span className="text-brick">*</span>
 </label>
 <select
 id="worker-agerange"
 value={editedWorker.agerange || ""}
 onChange={(e) => handleInputChange("agerange", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 >
 <option value="">Select Age Range</option>
 <option value="18-25">18-25</option>
 <option value="26-30">26-30</option>
 <option value="31-35">31-35</option>
 <option value="36-40">36-40</option>
 <option value="41-45">41-45</option>
 <option value="46-50">46-50</option>
 <option value="51 & Above">51 & Above</option>
 </select>
 </div>

 {/* Employment Status */}
 <div>
 <label htmlFor="worker-employment" className="block text-sm font-medium text-ink-700 mb-2">
 Employment Status <span className="text-brick">*</span>
 </label>
 <select
 id="worker-employment"
 value={editedWorker.employment || ""}
 onChange={(e) => handleInputChange("employment", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 >
 <option value="">Select Employment Status</option>
 <option value="Employed">Employed</option>
 <option value="Self-Employed">Self-Employed</option>
 <option value="Student">Student</option>
 <option value="Unemployed">Unemployed</option>
 </select>
 </div>

 {/* Occupation */}
 <div>
 <label htmlFor="worker-occupation" className="block text-sm font-medium text-ink-700 mb-2">
 Occupation
 </label>
 <input
 id="worker-occupation"
 type="text"
 value={editedWorker.occupation || ""}
 onChange={(e) => handleInputChange("occupation", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 />
 </div>

 {/* Address */}
 <div className="md:col-span-2">
 <label htmlFor="worker-address" className="block text-sm font-medium text-ink-700 mb-2">
 Address <span className="text-brick">*</span>
 </label>
 <textarea
 id="worker-address"
 value={editedWorker.address || ""}
 onChange={(e) => handleInputChange("address", e.target.value)}
 className="w-full px-3 py-2 border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-ink-900/10"
 rows={3}
 />
 </div>
 </div>
 
 {isSuperAdmin && workerAccessVerified && (
 <WorkerRolesCard
 workerId={workerId}
 departmentOptions={filterData.departments?.length ? filterData.departments : departmentOptions}
 teamOptions={teamOptions}
 />
 )}

 {/* Training history is visible to department leaders on the worker record. */}
 <section className="pt-6 border-t border-ink-200" aria-labelledby="worker-training-history">
 <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
 <div>
 <h2 id="worker-training-history" className="text-lg font-semibold text-ink-900">
 Training history
 </h2>
 <p className="mt-1 text-sm text-ink-500">
 Trainings this worker has enrolled in or completed.
 </p>
 </div>
 <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-500">
 <span><strong className="qc-num text-ink-900">{metricValue(trainingMetrics.total_trainings_taken, workerTrainings.length)}</strong> taken</span>
 <span><strong className="qc-num text-ink-900">{metricValue(trainingMetrics.completed, workerTrainings.filter((item) => String(item.status ?? item.training?.status).toLowerCase() === "completed").length)}</strong> completed</span>
 <span><strong className="qc-num text-ink-900">{metricValue(trainingMetrics.certificates, 0)}</strong> certificates</span>
 </div>
 </div>

 <div className="mt-4 overflow-hidden rounded-md border border-ink-200 bg-white">
 {trainingsLoading ? (
 <div className="p-5 text-sm text-center text-ink-500">Loading training history...</div>
 ) : trainingsError ? (
 <div className="p-5 text-sm text-center text-brick">
 <p>Training history could not be loaded.</p>
 <button
 type="button"
 onClick={() => { refetchTrainings(); refetchTrainingMetrics(); }}
 className="mt-2 font-medium underline underline-offset-2"
 >
 Try again
 </button>
 </div>
 ) : workerTrainings.length === 0 ? (
 <div className="p-5 text-sm text-center text-ink-500">No training records yet.</div>
 ) : (
 <div className="divide-y divide-ink-100">
 {workerTrainings.map((item, index) => {
 const training = item.training ?? item;
 const status = String(item.status ?? training.status ?? "enrolled").toLowerCase();
 const completedAt = item.completed_at ?? item.completion_date ?? training.completed_at;
 return (
 <div key={item.enrollment_id ?? item.id ?? training.id ?? index} className="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-3">
 <div className="min-w-0 flex-1">
 <div className="text-sm font-medium text-ink-900 truncate">{training.name ?? training.title ?? "Training"}</div>
 <div className="mt-0.5 text-xs text-ink-500">
 {completedAt ? `Completed ${new Date(completedAt).toLocaleDateString("en-GB")}` : "No completion date recorded"}
 </div>
 </div>
 <span className={`self-start sm:self-auto px-2 py-1 rounded text-xs font-medium capitalize ${
 status === "completed" ? "bg-forest/10 text-forest" : status === "ongoing" || status === "enrolled" ? "bg-mustard-50 text-mustard" : "bg-ink-100 text-ink-600"
 }`}>
 {status}
 </span>
 </div>
 );
 })}
 </div>
 )}
 </div>
 {trainingMetricsError && !trainingsError && (
 <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-500">
 <span>Training summary totals are temporarily unavailable; the history above is still current.</span>
 <button type="button" onClick={() => refetchTrainingMetrics()} className="font-medium text-ink-700 underline underline-offset-2">
 Retry summary
 </button>
 </div>
 )}
 </section>

 {/* Action Buttons */}
 <div className="flex justify-end space-x-3 pt-6 border-t border-ink-200">
 <button
 onClick={handleCancel}
 className="bg-ink-500 text-white px-6 py-2 rounded-lg hover:bg-ink-600"
 >
 Cancel
 </button>
 <button
 onClick={handleSave}
 disabled={isSaving || !hasChanges}
 className="bg-forest text-white px-6 py-2 rounded-lg hover:bg-forest/80 disabled:opacity-50 disabled:cursor-not-allowed"
 >
 {isSaving ? "Saving..." : "Save Changes"}
 </button>
 </div>
 </div>
 </div>
 </div>
 </Layout>
 </div>
 );
}
