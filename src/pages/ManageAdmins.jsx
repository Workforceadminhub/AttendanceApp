import { useConfirm } from "../components/ui/ConfirmDialog";
import { useState, useEffect, useRef, useMemo, useCallback, Fragment } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import Select from "react-select";
import Layout from "../components/Layout";
import GenericModal from "../components/GenericModal";
import LoadingState from "../components/LoadingState";
import PermissionsTreePicker from "../components/admins/PermissionsTreePicker";
import { toast } from "react-toastify";
import {
 fetchAdmins,
 createAdmin,
 updateAdmin,
 updateAdminProfile,
 deleteAdmin,
 inviteAdminByEmail,
 assignAccessByEmail,
} from "../services/admins";
import { fetchDepartments } from "../services/departments";
import { fetchHubSubTeams, fetchHubTeams } from "../services/hub/teams";
import {
 getEffectiveRouteList,
 getPostLoginPath,
 getTeamForDepartment,
 resolveAdminRoute,
 registerAdminRoute,
} from "../utils/routeObject";
import { getUserRole } from "../utils/getUserRole";
import { useInvalidateDepartments } from "../contexts/DepartmentsContext";
import {
 TrashIcon,
 ArrowUpIcon,
 ArrowDownIcon,
 PencilSquareIcon,
 ChevronDownIcon,
 ChevronRightIcon,
 UserCircleIcon,
 EnvelopeIcon,
} from "@heroicons/react/24/outline";

const selectStyles = {
 control: (base, state) => ({
 ...base,
 borderRadius: "0.375rem",
 borderColor: state.isFocused ? "#141413" : "#D4CFC4",
 boxShadow: state.isFocused ? "0 0 0 1px #141413" : "none",
 "&:hover": { borderColor: state.isFocused ? "#141413" : "#A8A297" },
 minHeight: "38px",
 fontSize: "0.875rem",
 }),
 menu: (base) => ({
 ...base,
 zIndex: 999999,
 borderRadius: "0.375rem",
 boxShadow: "0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06)",
 }),
 menuPortal: (base) => ({ ...base, zIndex: 999999 }),
 menuList: (base) => ({ ...base, maxHeight: "180px", padding: "4px" }),
 option: (base, { isFocused, isSelected }) => ({
 ...base,
 backgroundColor: isSelected ? "#141413" : isFocused ? "#F5F3EE" : "white",
 color: isSelected ? "white" : "#141413",
 borderRadius: "0.25rem",
 cursor: "pointer",
 fontSize: "0.875rem",
 }),
 singleValue: (base) => ({ ...base, fontSize: "0.875rem", color: "#141413" }),
 placeholder: (base) => ({ ...base, fontSize: "0.875rem", color: "#8A8479" }),
};

const ROLE_OPTIONS = [
 { label: "HOD", value: "HOD" },
 { label: "Sub Team Admin", value: "sub-team-admin" },
 { label: "Admin", value: "admin" },
 { label: "Super Admin", value: "super-admin" },
 { label: "Church Admin", value: "church-admin" },
 { label: "Workforce Admin", value: "wf-admin" },
];

export default function ManageAdmins() {
 const navigate = useNavigate();
 const confirm = useConfirm();
 const invalidateDepartments = useInvalidateDepartments();
 const [admins, setAdmins] = useState([]);
 const [departments, setDepartments] = useState([]);
 const [hubTeamOptions, setHubTeamOptions] = useState([]);
 const [hubSubTeamOptions, setHubSubTeamOptions] = useState([]);
 const [isLoading, setIsLoading] = useState(false);
 const [isSubmitting, setIsSubmitting] = useState(false);
 const hasFetched = useRef(false);

 // Modal states
 const [isAddModalOpen, setIsAddModalOpen] = useState(false);
 const [isEditModalOpen, setIsEditModalOpen] = useState(false);
 const [selectedAdmin, setSelectedAdmin] = useState(null);
 const [viewPermissionsAdmin, setViewPermissionsAdmin] = useState(null);
 const [isAssignRoleModalOpen, setIsAssignRoleModalOpen] = useState(false);
 const [assignRoleAdmin, setAssignRoleAdmin] = useState(null);
 const [assignRoleRole, setAssignRoleRole] = useState("");

 // Email RBAC modal: "invite" (temp password + email) or "access" (upsert access only)
 const [emailModalMode, setEmailModalMode] = useState(null);
 const [emailFormData, setEmailFormData] = useState({
 email: "",
 role: "",
 department: "",
 team: [],
 permissions: [],
 isactive: true,
 });

 // Sorting
 const [sortConfig, setSortConfig] = useState({ key: null, direction: "asc" });

 // Collapsed team groups (true = collapsed, default all collapsed)
 // Teams default to collapsed; only explicit toggles are stored.
 const [collapsedTeams, setCollapsedTeams] = useState({});

 // Add admin form (route is derived on submit - not stored in form state)
 const [formData, setFormData] = useState({
 code: "",
 role: "",
 department: "",
 team: [],
 permissions: [],
 });
 const [includeRole, setIncludeRole] = useState(false);

 // Edit admin form
 const [editFormData, setEditFormData] = useState({
 code: "",
 role: "",
 route: "",
 department: "",
 team: [],
 permissions: [],
 });
 const [updateRole, setUpdateRole] = useState(false);

 // Teams from GET /api/hub/teams (fallback: unique teams on departments)
 const teamOptions = useMemo(() => {
 if (hubTeamOptions.length > 0) {
 return hubTeamOptions.map((t) => t.value);
 }
 const teams = departments
 .map((d) => d.team)
 .filter((team) => team && team.trim() !== "");
 return [...new Set(teams)].sort();
 }, [hubTeamOptions, departments]);

 const departmentOptions = useMemo(() => {
 const names = [
 ...new Set(
 getEffectiveRouteList()
 .map((item) => item.department)
 .filter(Boolean)
 ),
 ].sort((a, b) => a.localeCompare(b));
 return names.map((name) => ({ value: name, label: name }));
 }, [departments]);

 // Sub-teams from GET /api/hub/sub-teams (fallback to departmentOptions if empty)
 const subTeamOptions = useMemo(
 () => (hubSubTeamOptions.length > 0 ? hubSubTeamOptions : departmentOptions),
 [hubSubTeamOptions, departmentOptions]
 );

 const findSubTeamOption = useCallback(
 (name) => {
 if (!name) return null;
 const lower = String(name).trim().toLowerCase();
 return (
 hubSubTeamOptions.find((s) => s.value.toLowerCase() === lower) || null
 );
 },
 [hubSubTeamOptions]
 );

 const isAddSubTeamAdmin = includeRole && formData.role === "sub-team-admin";
 const isEditSubTeamAdmin =
 (updateRole ? editFormData.role : selectedAdmin?.role) === "sub-team-admin";
 const isEmailSubTeamAdmin = emailFormData.role === "sub-team-admin";

 const landingRoute = useMemo(() => {
 const resolved = resolveAdminRoute({
 role: includeRole ? formData.role : undefined,
 department: formData.department,
 team: formData.team,
 });
 if (resolved) return resolved;
 if (isAddSubTeamAdmin) {
 return findSubTeamOption(formData.department)?.route || "";
 }
 return "";
 }, [formData.department, formData.team, formData.role, includeRole, isAddSubTeamAdmin, findSubTeamOption]);

  // Group departments by team for permissions UI
  const permissionsByTeam = useMemo(() => {
    const groups = {};
    getEffectiveRouteList().forEach((item) => {
      if (!groups[item.team]) groups[item.team] = [];
      if (!groups[item.team].includes(item.department)) {
        groups[item.team].push(item.department);
      }
    });
    // Sort teams alphabetically, sort departments within each team
    return Object.keys(groups)
      .sort()
      .map((team) => ({ team, departments: Array.from(new Set(groups[team])).sort() }));
  }, [departments]);

  // Set of currently active department and meta team names for filtering out stale permission tokens
  const activeDeptAndTeamNames = useMemo(() => {
    const names = new Set([
      "Super Admin",
      "Church Admin",
      "Districts",
      "General Service",
      "Interactive Groups",
      "Maturity",
      "Membership",
      "Ministry",
      "Mission",
      "NLP",
      "Next Gen",
      "Programs",
      "Senior Leadership",
    ]);
    if (Array.isArray(departments)) {
      departments.forEach((d) => {
        const name = d.name || d.department;
        if (name && d.isactive !== false) names.add(name);
      });
    }
    hubSubTeamOptions.forEach((st) => {
      if (st?.value) names.add(st.value);
    });
    return names;
  }, [departments, hubSubTeamOptions]);

  // Clean and deduplicate permissions, filtering out obsolete renamed department names
  const getCleanPermissions = useCallback(
    (adminPerms) => {
      if (!Array.isArray(adminPerms)) return [];
      const unique = Array.from(new Set(adminPerms.filter(Boolean)));
      if (activeDeptAndTeamNames.size > 13) {
        const valid = unique.filter((p) => activeDeptAndTeamNames.has(p));
        return valid.length > 0 ? valid : unique;
      }
      return unique;
    },
    [activeDeptAndTeamNames]
  );

  const { isSuperAdmin, user } = getUserRole();

  // Check if user is super admin
  useEffect(() => {
    if (!user || !isSuperAdmin) {
      toast.error("Access denied. Super Admin access required.");
      navigate(getPostLoginPath(user), { replace: true });
    }
  }, [isSuperAdmin, navigate, user]);

 // Fetch admins and departments
 const loadingRef = useRef(false);
 const loadAdmins = useCallback(async () => {
 if (!isSuperAdmin || loadingRef.current) return;
 loadingRef.current = true;
 setIsLoading(true);
 try {
 const data = await fetchAdmins();
 setAdmins(Array.isArray(data) ? data : []);
 } catch {
 toast.error("Failed to fetch admins");
 } finally {
 loadingRef.current = false;
 setIsLoading(false);
 }
 }, [isSuperAdmin]);

 const loadDepartments = useCallback(async () => {
 if (!isSuperAdmin) return;
 try {
 const [data, teams, subTeams] = await Promise.all([
 fetchDepartments(),
 fetchHubTeams().catch(() => []),
 fetchHubSubTeams().catch(() => []),
 ]);
 setDepartments(Array.isArray(data) ? data : []);
 setHubTeamOptions(Array.isArray(teams) ? teams : []);
 setHubSubTeamOptions(Array.isArray(subTeams) ? subTeams : []);
 } catch {
 // Silent fail - departments/teams/sub-teams are for dropdown options
 }
 }, [isSuperAdmin]);

 useEffect(() => {
 if (!isSuperAdmin || hasFetched.current) return;
 hasFetched.current = true;
 void loadAdmins();
 void loadDepartments();
 }, [isSuperAdmin, loadAdmins, loadDepartments]);


 // Form handlers
 const handleInputChange = (e) => {
 const { name, value } = e.target;
 setFormData((prev) => ({ ...prev, [name]: value }));
 };

 // Add admin
 const handleOpenAddModal = () => {
 setFormData({
 code: "",
 role: "",
 department: "",
 team: [],
 permissions: [],
 });
 setIncludeRole(false);
 setIsAddModalOpen(true);
 };

 const handleAddSubmit = async (e) => {
 e.preventDefault();
 if (!formData.code.trim()) {
 toast.error("Admin code is required");
 return;
 }
 if (!formData.department.trim()) {
 toast.error("Department is required");
 return;
 }
 if (!formData.team.length) {
 toast.error("Team is required");
 return;
 }
 if (includeRole && !formData.role) {
 toast.error("Please select a role");
 return;
 }
 if (!landingRoute) {
 toast.error(
 "Could not determine a landing route. Pick a known department and matching team."
 );
 return;
 }

 setIsSubmitting(true);
 try {
 const adminData = {
 code: formData.code.trim(),
 department: formData.department.trim(),
 team: formData.team.join(", "),
 route: landingRoute,
 permissions: formData.permissions,
 ...(includeRole && formData.role ? { role: formData.role } : {}),
 };
 await createAdmin(adminData);
 registerAdminRoute({
 department: adminData.department,
 route: adminData.route,
 team: adminData.team,
 });
 toast.success("Admin created successfully");
 invalidateDepartments();
 setIsAddModalOpen(false);
 await loadAdmins();
 } catch (error) {
 toast.error(error.message || "Failed to create admin");
 } finally {
 setIsSubmitting(false);
 }
 };

 // Edit admin
 const handleOpenEditModal = (admin) => {
 setSelectedAdmin(admin);
 // Parse team - could be a comma-separated string or array
 let teamArr = [];
 if (Array.isArray(admin.team)) {
 teamArr = admin.team;
 } else if (typeof admin.team === "string" && admin.team.trim()) {
 teamArr = admin.team.split(",").map((t) => t.trim()).filter(Boolean);
 }
 setEditFormData({
 code: admin.code || "",
 role: admin.role || "",
 route: admin.route || "",
 department: admin.department || "",
 team: teamArr,
 permissions: getCleanPermissions(admin.permissions),
 });
 setUpdateRole(false);
 setIsEditModalOpen(true);
 };

 // Quick "Assign Role" action – opens dedicated modal with only role field
 const handleAssignRole = (admin) => {
 setAssignRoleAdmin(admin);
 setAssignRoleRole(admin.role || "");
 setIsAssignRoleModalOpen(true);
 };

 const handleAssignRoleSubmit = async (e) => {
 e.preventDefault();
 if (!assignRoleAdmin) return;

 if (!assignRoleRole) {
 toast.error("Please select a role");
 return;
 }

 setIsSubmitting(true);
 try {
 await updateAdmin(assignRoleAdmin.id, { role: assignRoleRole });
 toast.success("Role updated successfully");
 setIsAssignRoleModalOpen(false);
 setAssignRoleAdmin(null);
 setAssignRoleRole("");
 await loadAdmins();
 } catch (error) {
 toast.error(error.message || "Failed to update role");
 } finally {
 setIsSubmitting(false);
 }
 };

 // Email RBAC: open invite modal (blank) or access modal (optionally prefilled from a row)
 const handleOpenEmailModal = (mode, admin = null) => {
 let teamArr = [];
 if (admin) {
 if (Array.isArray(admin.team)) {
 teamArr = admin.team;
 } else if (typeof admin.team === "string" && admin.team.trim()) {
 teamArr = admin.team.split(",").map((t) => t.trim()).filter(Boolean);
 }
 }
 setEmailFormData({
 email: admin?.email || "",
 role: admin?.role || "",
 department: admin?.department || "",
 team: teamArr,
 permissions: admin && Array.isArray(admin.permissions) ? [...admin.permissions] : [],
 isactive: admin?.isactive !== false,
 });
 setEmailModalMode(mode);
 };

 const handleEmailModalSubmit = async (e) => {
 e.preventDefault();
 const email = emailFormData.email.trim();
 if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
 toast.error("A valid email is required");
 return;
 }

 setIsSubmitting(true);
 try {
 // Backend scope filtering reads departments from `permissions`, so the
 // selected department must always be included or the invitee sees no data.
 const payload = {
 email,
 team: emailFormData.team.join(", "),
 department: emailFormData.department,
 permissions: emailFormData.department
 ? [...new Set([...emailFormData.permissions, emailFormData.department])]
 : emailFormData.permissions,
 role: emailFormData.role,
 };
 if (emailModalMode === "invite") {
 await inviteAdminByEmail(payload);
 toast.success("Invite sent. The user will receive a temporary password by email.");
 } else {
 await assignAccessByEmail({ ...payload, isactive: emailFormData.isactive });
 toast.success("Access updated successfully");
 }
 setEmailModalMode(null);
 await loadAdmins();
 } catch (error) {
 // 502 on invite means the access row and temp password were saved but the
 // invite email failed to send, so treat it as a partial success.
 if (emailModalMode === "invite" && error?.status === 502) {
 toast.warn(
 "Invite saved, but the email could not be sent. Retry the invite to resend it."
 );
 setEmailModalMode(null);
 await loadAdmins();
 } else {
 toast.error(
 error.message ||
 (emailModalMode === "invite" ? "Failed to send invite" : "Failed to assign access")
 );
 }
 } finally {
 setIsSubmitting(false);
 }
 };

 const handleEditSubmit = async (e) => {
 e.preventDefault();
 if (!selectedAdmin) return;

 if (updateRole && !editFormData.role) {
 toast.error("Please select a role");
 return;
 }

 setIsSubmitting(true);
 try {
 const previousTeam = Array.isArray(selectedAdmin.team)
 ? selectedAdmin.team
 : String(selectedAdmin.team || "")
 .split(",")
 .map((team) => team.trim())
 .filter(Boolean);
 const profileChanged =
 editFormData.department !== (selectedAdmin.department || "") ||
 editFormData.team.join(",") !== previousTeam.join(",");
 const updateData = {
 permissions: editFormData.permissions,
 };
 if (updateRole) {
 updateData.role = editFormData.role;
 }
 if (profileChanged) {
 await updateAdminProfile(selectedAdmin.id, {
 department: editFormData.department,
 team: editFormData.team.join(", "),
 });
 }
 await updateAdmin(selectedAdmin.id, updateData);
 toast.success("Admin updated successfully");
 setIsEditModalOpen(false);
 setSelectedAdmin(null);
 await loadAdmins();
 } catch (error) {
 toast.error(error.message || "Failed to update admin");
 } finally {
 setIsSubmitting(false);
 }
 };

 // Delete admin
 const handleDelete = async (admin) => {
 if (!(await confirm({ title: "Delete admin", message: `Delete admin "${admin.code || admin.department}"? This cannot be undone.`, confirmLabel: "Delete", danger: true }))) return;

 setIsSubmitting(true);
 try {
 await deleteAdmin(admin.id);
 toast.success("Admin deleted successfully");
 await loadAdmins();
 } catch (error) {
 toast.error(error.message || "Failed to delete admin");
 } finally {
 setIsSubmitting(false);
 }
 };

 // Sorting
 const handleSort = (columnKey) => {
 setSortConfig((prev) => {
 if (prev.key === columnKey) {
 return { key: columnKey, direction: prev.direction === "asc" ? "desc" : "asc" };
 }
 return { key: columnKey, direction: "asc" };
 });
 };

 const getSortIcon = (columnKey) => {
 if (sortConfig.key !== columnKey) return null;
 return sortConfig.direction === "asc" ? (
 <ArrowUpIcon className="h-3 w-3 inline-block ml-1" />
 ) : (
 <ArrowDownIcon className="h-3 w-3 inline-block ml-1" />
 );
 };

 const sortedAdmins = useMemo(() => {
 const items = Array.isArray(admins) ? [...admins] : [];
    if (!sortConfig.key) {
      return items.sort((a, b) => {
        const numA = Number(a?.id ?? a?._id);
        const numB = Number(b?.id ?? b?._id);
        if (!isNaN(numA) && !isNaN(numB) && a?.id !== null && b?.id !== null && a?.id !== "" && b?.id !== "") {
          return numA - numB;
        }
        return String(a?.id ?? a?._id ?? "").localeCompare(String(b?.id ?? b?._id ?? ""));
      });
    }

 return items.sort((a, b) => {
 let aValue = a[sortConfig.key];
 let bValue = b[sortConfig.key];

 if (Array.isArray(aValue)) aValue = aValue.join(", ");
 if (Array.isArray(bValue)) bValue = bValue.join(", ");

 if (aValue === null || aValue === undefined || aValue === "") return 1;
 if (bValue === null || bValue === undefined || bValue === "") return -1;

 const aStr = String(aValue).toLowerCase();
 const bStr = String(bValue).toLowerCase();

 if (aStr < bStr) return sortConfig.direction === "asc" ? -1 : 1;
 if (aStr > bStr) return sortConfig.direction === "asc" ? 1 : -1;
 return 0;
 });
 }, [admins, sortConfig]);

 // Group admins by team
 const groupedByTeam = useMemo(() => {
 const groups = {};
 sortedAdmins.forEach((admin) => {
 const team = admin.team && String(admin.team).trim() ? String(admin.team).trim() : "Unassigned";
 if (!groups[team]) groups[team] = [];
 groups[team].push(admin);
 });
 // Sort team names alphabetically, but keep "Unassigned" at the end
 const teamNames = Object.keys(groups).sort((a, b) => {
 if (a === "Unassigned") return 1;
 if (b === "Unassigned") return -1;
 return a.localeCompare(b);
 });
 return teamNames.map((team) => ({ team, admins: groups[team] }));
 }, [sortedAdmins]);

 const isTeamCollapsed = (team) => collapsedTeams[team] ?? true;

 const toggleTeamCollapse = (team) => {
 setCollapsedTeams((prev) => ({ ...prev, [team]: !(prev[team] ?? true) }));
 };

 if (!user || !isSuperAdmin) {
 return <Navigate to={getPostLoginPath(user)} replace />;
 }

 return (
 <div className="min-h-screen bg-cream">
 <Layout>
 <div>
 <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
 <div>
 <div className="qc-eyebrow">Super Admin</div>
 <h1 className="mt-1 text-2xl sm:text-3xl font-medium text-ink-900 tracking-tight">
 Admins
 </h1>
 <p className="mt-1 text-sm text-ink-500">
 Manage admin users, roles, and permissions.
 </p>
 </div>
 <div className="flex flex-wrap gap-2">
 <button
 type="button"
 className="qc-btn-primary"
 onClick={handleOpenAddModal}
 disabled={isLoading}
 >
 Add admin
 </button>
 <button
 type="button"
 className="qc-btn-ghost"
 onClick={() => handleOpenEmailModal("invite")}
 disabled={isLoading}
 >
 Invite by email
 </button>
 <button
 type="button"
 className="qc-btn-ghost"
 onClick={() => handleOpenEmailModal("access")}
 disabled={isLoading}
 >
 Assign access
 </button>
 <button
 type="button"
 className="qc-btn-ghost"
 onClick={loadAdmins}
 disabled={isLoading}
 >
 Refresh
 </button>
 </div>
 </div>

 <div>
 <div className="qc-card overflow-hidden">
 {isLoading ? (
 <div className="p-8">
 <LoadingState />
 </div>
 ) : (
 <div className="overflow-x-auto">
 <table className="min-w-full divide-y divide-ink-200">
 <thead className="bg-cream">
 <tr>
 <th className="px-6 py-3 text-left text-xs font-medium text-ink-500 uppercase tracking-wider">
 <button
 onClick={() => handleSort("id")}
 className="flex items-center hover:text-ink-700"
 >
 <span>ID</span>
 {getSortIcon("id")}
 </button>
 </th>
 <th className="px-6 py-3 text-left text-xs font-medium text-ink-500 uppercase tracking-wider">
 <button
 onClick={() => handleSort("code")}
 className="flex items-center hover:text-ink-700"
 >
 <span>Code</span>
 {getSortIcon("code")}
 </button>
 </th>
 <th className="px-6 py-3 text-left text-xs font-medium text-ink-500 uppercase tracking-wider">
 <button
 onClick={() => handleSort("email")}
 className="flex items-center hover:text-ink-700"
 >
 <span>Email</span>
 {getSortIcon("email")}
 </button>
 </th>
 <th className="px-6 py-3 text-left text-xs font-medium text-ink-500 uppercase tracking-wider">
 <button
 onClick={() => handleSort("role")}
 className="flex items-center hover:text-ink-700"
 >
 <span>Role</span>
 {getSortIcon("role")}
 </button>
 </th>
 <th className="px-6 py-3 text-left text-xs font-medium text-ink-500 uppercase tracking-wider">
 <button
 onClick={() => handleSort("department")}
 className="flex items-center hover:text-ink-700"
 >
 <span>Department</span>
 {getSortIcon("department")}
 </button>
 </th>
 <th className="px-6 py-3 text-left text-xs font-medium text-ink-500 uppercase tracking-wider">
 Permissions
 </th>
 <th className="px-6 py-3 text-left text-xs font-medium text-ink-500 uppercase tracking-wider">
 Actions
 </th>
 </tr>
 </thead>
 <tbody className="bg-white divide-y divide-ink-200">
 {groupedByTeam.map((group) => (
 <Fragment key={group.team}>
 {/* Team group header */}
 <tr
 className="bg-cream-200 cursor-pointer select-none hover:bg-ink-200 transition-colors"
 onClick={() => toggleTeamCollapse(group.team)}
 >
 <td
 colSpan="7"
 className="px-6 py-2 text-sm font-semibold text-ink-700"
 >
 <div className="flex items-center">
 {isTeamCollapsed(group.team) ? (
 <ChevronRightIcon className="h-4 w-4 mr-2 text-ink-500" />
 ) : (
 <ChevronDownIcon className="h-4 w-4 mr-2 text-ink-500" />
 )}
 {group.team}
 <span className="ml-2 text-xs font-normal text-ink-500">
 ({group.admins.length} admin{group.admins.length !== 1 ? "s" : ""})
 </span>
 </div>
 </td>
 </tr>
 {!isTeamCollapsed(group.team) && group.admins.map((admin) => (
 <tr key={admin.id} className="hover:bg-cream">
 <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-ink-900">
 {admin.id}
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-sm text-ink-900">
 {admin.code}
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-sm text-ink-900">
 {admin.email || <span className="text-ink-400">-</span>}
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-sm">
 <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-ink-100 text-ink-900">
 {admin.role}
 </span>
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-sm text-ink-900">
 {admin.department}
 </td>
 <td className="px-6 py-4 text-sm text-ink-900">
 <div className="flex flex-wrap gap-1 max-w-xs">
 {(() => {
 const cleanPerms = getCleanPermissions(admin.permissions);
 return cleanPerms.length > 0 ? (
 <>
 {cleanPerms.slice(0, 5).map((perm) => (
 <span
 key={perm}
 className="inline-flex px-2 py-0.5 text-xs font-medium rounded bg-cream-200 text-ink-700"
 >
 {perm}
 </span>
 ))}
 {cleanPerms.length > 5 && (
 <button
 type="button"
 onClick={() => setViewPermissionsAdmin(admin)}
 className="inline-flex px-2 py-0.5 text-xs font-medium rounded bg-ink-100 text-ink-900 hover:bg-blue-200 cursor-pointer"
 >
 +{cleanPerms.length - 5} more
 </button>
 )}
 </>
 ) : (
 <span className="text-ink-400">-</span>
 );
 })()}
 </div>
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-sm text-ink-900">
 <div className="flex items-center space-x-2">
 <button
 onClick={() => handleOpenEditModal(admin)}
 className="text-ink-900 hover:text-ink-900"
 title="Edit Admin"
 >
 <PencilSquareIcon className="h-4 w-4" />
 </button>
 <button
 onClick={() => handleAssignRole(admin)}
 className="text-ink-900 hover:text-ink-900"
 title="Assign Role"
 type="button"
 >
 <UserCircleIcon className="h-4 w-4" />
 </button>
 <button
 onClick={() => handleOpenEmailModal("access", admin)}
 className="text-ink-900 hover:text-ink-900"
 title="Assign Access by Email"
 type="button"
 >
 <EnvelopeIcon className="h-4 w-4" />
 </button>
 <button
 onClick={() => handleDelete(admin)}
 disabled={isLoading}
 className="text-brick hover:text-brick/80 disabled:opacity-50"
 title="Delete Admin"
 >
 <TrashIcon className="h-4 w-4" />
 </button>
 </div>
 </td>
 </tr>
 ))}
 </Fragment>
 ))}

 {sortedAdmins.length === 0 && (
 <tr>
 <td
 colSpan="7"
 className="px-6 py-8 text-center text-ink-500"
 >
 <div className="flex flex-col items-center">
 <svg
 className="w-12 h-12 text-ink-400 mb-4"
 fill="none"
 stroke="currentColor"
 viewBox="0 0 24 24"
 >
 <path
 strokeLinecap="round"
 strokeLinejoin="round"
 strokeWidth={2}
 d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"
 />
 </svg>
 <p className="text-lg font-medium text-ink-900 mb-2">
 No admins found
 </p>
 <p className="text-sm text-ink-500">
 Click "Add Admin" to create one.
 </p>
 </div>
 </td>
 </tr>
 )}
 </tbody>
 </table>
 </div>
 )}
 </div>
 </div>
 </div>
 </Layout>

 {/* Add Admin Modal */}
 <GenericModal
 isOpen={isAddModalOpen}
 onClose={() => setIsAddModalOpen(false)}
 title="Add Admin"
 size="medium"
 >
 <form onSubmit={handleAddSubmit} className="space-y-4">
 <div>
 <label
 htmlFor="code"
 className="block text-sm font-medium text-ink-700"
 >
 Admin Code *
 </label>
 <input
 type="text"
 id="code"
 name="code"
 value={formData.code}
 onChange={handleInputChange}
 className="mt-1 block w-full rounded-md border-ink-300 focus:border-ink-900 focus:ring-ink-900/10 sm:text-sm border px-3 py-2"
 placeholder="e.g. ADMIN1"
 />
 </div>

 <div>
 <div className="flex items-center justify-between mb-1">
 <label className="block text-sm font-medium text-ink-700">
 Role
 </label>
 <label className="flex items-center space-x-2 cursor-pointer">
 <input
 type="checkbox"
 checked={includeRole}
 onChange={(e) => {
 setIncludeRole(e.target.checked);
 if (!e.target.checked) {
 setFormData((prev) => ({ ...prev, role: "" }));
 }
 }}
 className="h-4 w-4 text-ink-900 focus:ring-ink-900/10 border-ink-300 rounded"
 />
 <span className="text-xs text-ink-500">Include role</span>
 </label>
 </div>
 <Select
 options={ROLE_OPTIONS}
 value={ROLE_OPTIONS.find((r) => r.value === formData.role) || null}
 onChange={(opt) => setFormData((prev) => ({ ...prev, role: opt?.value || "" }))}
 placeholder="Select a role"
 styles={selectStyles}
 menuPlacement="auto"
 menuPortalTarget={typeof document !== "undefined" ? document.body : null}
 menuPosition="fixed"
 isDisabled={!includeRole}
 />
 {!includeRole && (
 <p className="text-xs text-ink-400 mt-1">Check "Include role" to assign a role</p>
 )}
 </div>

 <div>
 <label className="block text-sm font-medium text-ink-700 mb-1">
 {isAddSubTeamAdmin ? "Sub-team *" : "Department *"}
 </label>
 <Select
 options={isAddSubTeamAdmin ? subTeamOptions : departmentOptions}
 value={
 (isAddSubTeamAdmin ? subTeamOptions : departmentOptions).find(
 (d) => d.value === formData.department
 ) || (formData.department ? { value: formData.department, label: formData.department } : null)
 }
 onChange={(opt) => {
 const department = opt?.value || "";
 const teamForDept =
 (isAddSubTeamAdmin ? opt?.team : null) ||
 (department ? getTeamForDepartment(department) : null);
 const subTeamDepts =
 isAddSubTeamAdmin && Array.isArray(opt?.departments) && opt.departments.length > 0
 ? opt.departments
 : null;
 setFormData((prev) => ({
 ...prev,
 department,
 team: teamForDept ? [teamForDept] : prev.team,
 permissions:
 subTeamDepts && prev.permissions.length === 0 ? subTeamDepts : prev.permissions,
 }));
 }}
 placeholder={isAddSubTeamAdmin ? "Select sub-team" : "Select department"}
 styles={selectStyles}
 menuPlacement="auto"
 menuPortalTarget={typeof document !== "undefined" ? document.body : null}
 menuPosition="fixed"
 isClearable
 />
 </div>

 <div>
 <label className="block text-sm font-medium text-ink-700 mb-1">
 Team *
 </label>
 <Select
 isMulti
 options={teamOptions.map((t) => ({ value: t, label: t }))}
 value={formData.team.map((t) => ({ value: t, label: t }))}
 onChange={(opts) =>
 setFormData((prev) => ({
 ...prev,
 team: opts ? opts.map((o) => o.value) : [],
 }))
 }
 placeholder="Select team(s)"
 styles={selectStyles}
 menuPlacement="auto"
 menuPortalTarget={typeof document !== "undefined" ? document.body : null}
 menuPosition="fixed"
 isClearable
 />
 </div>

 <div>
 <label className="block text-sm font-medium text-ink-700">
 Landing route
 </label>
 <div
 className={`mt-1 block w-full rounded-md border sm:text-sm border px-3 py-2 ${
 landingRoute
 ? "border-ink-200 bg-cream-200 text-ink-700"
 : "border-amber-300 bg-amber-50 text-amber-800"
 }`}
 >
 {landingRoute ? (
 <>
 <span className="font-medium">{landingRoute}</span>
 <span className="text-ink-500 ml-2">
 → /dashboard{landingRoute}
 </span>
 </>
 ) : (
 "Select department and team to preview landing page"
 )}
 </div>
 <p className="text-xs text-ink-400 mt-1">
 Auto-set on create. HOD uses the department route; team admin uses /admin/team.
 </p>
 </div>

 <PermissionsTreePicker
 value={formData.permissions}
 onChange={(permissions) => setFormData((prev) => ({ ...prev, permissions }))}
 groups={permissionsByTeam}
 />

 <div className="flex justify-end space-x-3 pt-4">
 <button
 type="button"
 onClick={() => setIsAddModalOpen(false)}
 className="px-4 py-2 text-sm font-medium text-ink-700 bg-cream-200 rounded-md hover:bg-ink-200"
 disabled={isSubmitting}
 >
 Cancel
 </button>
 <button
 type="submit"
 className="px-4 py-2 text-sm font-medium text-white bg-ink-900 rounded-md hover:bg-ink-800 disabled:opacity-50"
 disabled={isSubmitting}
 >
 {isSubmitting ? "Creating..." : "Create Admin"}
 </button>
 </div>
 </form>
 </GenericModal>

 {/* Edit Admin Modal */}
 <GenericModal
 isOpen={isEditModalOpen}
 onClose={() => {
 setIsEditModalOpen(false);
 setSelectedAdmin(null);
 }}
 title={`Edit Admin - ${selectedAdmin?.code || ""}`}
 size="medium"
 >
 <form onSubmit={handleEditSubmit} className="space-y-4">
 {/* Admin code is not editable through the API. */}
 <div>
 <label className="block text-sm font-medium text-ink-400">
 Admin Code
 </label>
 <input
 type="text"
 value={editFormData.code}
 disabled
 className="mt-1 block w-full rounded-md border-ink-200 bg-cream-200 text-ink-500 sm:text-sm border px-3 py-2 cursor-not-allowed"
 />
 </div>

 <div>
 <label className="block text-sm font-medium text-ink-700 mb-1">
 {isEditSubTeamAdmin ? "Sub-team" : "Department"}
 </label>
 <Select
 options={isEditSubTeamAdmin ? subTeamOptions : departmentOptions}
 value={
 (isEditSubTeamAdmin ? subTeamOptions : departmentOptions).find(
 (d) => d.value === editFormData.department
 ) || (editFormData.department ? { value: editFormData.department, label: editFormData.department } : null)
 }
 onChange={(opt) => {
 const department = opt?.value || "";
 const teamForDept =
 (isEditSubTeamAdmin ? opt?.team : null) ||
 (department ? getTeamForDepartment(department) : null);
 setEditFormData((prev) => ({
 ...prev,
 department,
 team: teamForDept ? [teamForDept] : prev.team,
 }));
 }}
 placeholder={isEditSubTeamAdmin ? "Select sub-team" : "Select department"}
 styles={selectStyles}
 menuPlacement="auto"
 menuPortalTarget={typeof document !== "undefined" ? document.body : null}
 menuPosition="fixed"
 isClearable
 />
 </div>

 <div>
 <label className="block text-sm font-medium text-ink-700 mb-1">
 Team
 </label>
 <Select
 isMulti
 options={teamOptions.map((team) => ({ value: team, label: team }))}
 value={editFormData.team.map((team) => ({ value: team, label: team }))}
 onChange={(options) =>
 setEditFormData((prev) => ({
 ...prev,
 team: options ? options.map((option) => option.value) : [],
 }))
 }
 placeholder="Select team(s)"
 styles={selectStyles}
 menuPlacement="auto"
 menuPortalTarget={typeof document !== "undefined" ? document.body : null}
 menuPosition="fixed"
 isClearable
 />
 </div>

 <div>
 <label className="block text-sm font-medium text-ink-400">
 Landing route
 </label>
 <input
 type="text"
 value={
 resolveAdminRoute({
 role: updateRole ? editFormData.role : selectedAdmin?.role,
 department: editFormData.department,
 team: editFormData.team,
 }) ||
 (isEditSubTeamAdmin ? findSubTeamOption(editFormData.department)?.route : "") ||
 "No automatic route available"
 }
 disabled
 className="mt-1 block w-full rounded-md border-ink-200 bg-cream-200 text-ink-500 sm:text-sm border px-3 py-2 cursor-not-allowed"
 />
 <p className="text-xs text-ink-400 mt-1">Derived from the selected role, department, and team.</p>
 </div>

 <hr className="border-ink-200" />

 {/* Editable fields */}
 <div>
 <div className="flex items-center justify-between mb-1">
 <label className="block text-sm font-medium text-ink-700">
 Role
 </label>
 <label className="flex items-center space-x-2 cursor-pointer">
 <input
 type="checkbox"
 checked={updateRole}
 onChange={(e) => setUpdateRole(e.target.checked)}
 className="h-4 w-4 text-ink-900 focus:ring-ink-900/10 border-ink-300 rounded"
 />
 <span className="text-xs text-ink-500">Update role</span>
 </label>
 </div>
 <Select
 options={ROLE_OPTIONS}
 value={ROLE_OPTIONS.find((r) => r.value === editFormData.role) || null}
 onChange={(opt) => setEditFormData((prev) => ({ ...prev, role: opt?.value || "" }))}
 placeholder="Select a role"
 styles={selectStyles}
 menuPlacement="auto"
 menuPortalTarget={typeof document !== "undefined" ? document.body : null}
 menuPosition="fixed"
 isDisabled={!updateRole}
 />
 {!updateRole && (
 <p className="text-xs text-ink-400 mt-1">Check "Update role" to change the role</p>
 )}
 </div>

 <PermissionsTreePicker
 value={editFormData.permissions}
 onChange={(permissions) => setEditFormData((prev) => ({ ...prev, permissions }))}
 groups={permissionsByTeam}
 />

 <div className="flex justify-end space-x-3 pt-4">
 <button
 type="button"
 onClick={() => {
 setIsEditModalOpen(false);
 setSelectedAdmin(null);
 }}
 className="px-4 py-2 text-sm font-medium text-ink-700 bg-cream-200 rounded-md hover:bg-ink-200"
 disabled={isSubmitting}
 >
 Cancel
 </button>
 <button
 type="submit"
 className="px-4 py-2 text-sm font-medium text-white bg-ink-900 rounded-md hover:bg-ink-800 disabled:opacity-50"
 disabled={isSubmitting}
 >
 {isSubmitting ? "Saving..." : "Update Admin"}
 </button>
 </div>
 </form>
 </GenericModal>

 {/* Assign Role Modal */}
 <GenericModal
 isOpen={isAssignRoleModalOpen}
 onClose={() => {
 setIsAssignRoleModalOpen(false);
 setAssignRoleAdmin(null);
 setAssignRoleRole("");
 }}
 title={`Assign Role - ${assignRoleAdmin?.code || ""}`}
 size="medium"
 >
 <form onSubmit={handleAssignRoleSubmit} className="space-y-4">
 <div>
 <label className="block text-sm font-medium text-ink-700">
 Role
 </label>
 <Select
 options={ROLE_OPTIONS}
 value={ROLE_OPTIONS.find((r) => r.value === assignRoleRole) || null}
 onChange={(opt) => setAssignRoleRole(opt?.value || "")}
 placeholder="Select a role"
 styles={selectStyles}
 menuPlacement="auto"
 menuPortalTarget={typeof document !== "undefined" ? document.body : null}
 menuPosition="fixed"
 />
 </div>

 <div className="flex justify-end space-x-3 pt-2">
 <button
 type="button"
 onClick={() => {
 setIsAssignRoleModalOpen(false);
 setAssignRoleAdmin(null);
 setAssignRoleRole("");
 }}
 className="px-4 py-2 text-sm font-medium text-ink-700 bg-cream-200 rounded-md hover:bg-ink-200"
 disabled={isSubmitting}
 >
 Cancel
 </button>
 <button
 type="submit"
 className="px-4 py-2 text-sm font-medium text-white bg-ink-900 rounded-md hover:bg-ink-700 disabled:opacity-50"
 disabled={isSubmitting}
 >
 {isSubmitting ? "Updating..." : "Update Role"}
 </button>
 </div>
 </form>
 </GenericModal>

 {/* Email RBAC Modal - Invite by email / Assign access by email */}
 <GenericModal
 isOpen={!!emailModalMode}
 onClose={() => setEmailModalMode(null)}
 title={emailModalMode === "invite" ? "Invite Admin by Email" : "Assign Access by Email"}
 size="medium"
 >
 <form onSubmit={handleEmailModalSubmit} className="space-y-4">
 <p className="text-xs text-ink-500">
 {emailModalMode === "invite"
 ? "Sends an invite email with a temporary password. The user must reset it on first sign in."
 : "Creates or updates team, department, role, and permissions for this email. No password is set."}
 </p>

 <div>
 <label htmlFor="rbac-email" className="block text-sm font-medium text-ink-700">
 Email *
 </label>
 <input
 type="email"
 id="rbac-email"
 value={emailFormData.email}
 onChange={(e) =>
 setEmailFormData((prev) => ({ ...prev, email: e.target.value }))
 }
 className="mt-1 block w-full rounded-md border-ink-300 focus:border-ink-900 focus:ring-ink-900/10 sm:text-sm border px-3 py-2"
 placeholder="e.g. hod.sound@church.org"
 />
 </div>

 <div>
 <label className="block text-sm font-medium text-ink-700 mb-1">
 Role
 </label>
 <Select
 options={ROLE_OPTIONS}
 value={ROLE_OPTIONS.find((r) => r.value === emailFormData.role) || null}
 onChange={(opt) =>
 setEmailFormData((prev) => ({ ...prev, role: opt?.value || "" }))
 }
 placeholder="Select a role (optional)"
 styles={selectStyles}
 menuPlacement="auto"
 menuPortalTarget={typeof document !== "undefined" ? document.body : null}
 menuPosition="fixed"
 isClearable
 />
 </div>

 <div>
 <label className="block text-sm font-medium text-ink-700 mb-1">
 {isEmailSubTeamAdmin ? "Sub-team" : "Department"}
 </label>
 <Select
 options={isEmailSubTeamAdmin ? subTeamOptions : departmentOptions}
 value={
 (isEmailSubTeamAdmin ? subTeamOptions : departmentOptions).find(
 (d) => d.value === emailFormData.department
 ) || (emailFormData.department ? { value: emailFormData.department, label: emailFormData.department } : null)
 }
 onChange={(opt) => {
 const department = opt?.value || "";
 const teamForDept =
 (isEmailSubTeamAdmin ? opt?.team : null) ||
 (department ? getTeamForDepartment(department) : null);
 const subTeamDepts =
 isEmailSubTeamAdmin && Array.isArray(opt?.departments) && opt.departments.length > 0
 ? opt.departments
 : null;
 setEmailFormData((prev) => ({
 ...prev,
 department,
 team: teamForDept ? [teamForDept] : prev.team,
 permissions:
 subTeamDepts && prev.permissions.length === 0 ? subTeamDepts : prev.permissions,
 }));
 }}
 placeholder={isEmailSubTeamAdmin ? "Select sub-team (optional)" : "Select department (optional)"}
 styles={selectStyles}
 menuPlacement="auto"
 menuPortalTarget={typeof document !== "undefined" ? document.body : null}
 menuPosition="fixed"
 isClearable
 />
 </div>

 <div>
 <label className="block text-sm font-medium text-ink-700 mb-1">
 Team
 </label>
 <Select
 isMulti
 options={teamOptions.map((t) => ({ value: t, label: t }))}
 value={emailFormData.team.map((t) => ({ value: t, label: t }))}
 onChange={(opts) =>
 setEmailFormData((prev) => ({
 ...prev,
 team: opts ? opts.map((o) => o.value) : [],
 }))
 }
 placeholder="Select team(s) (optional)"
 styles={selectStyles}
 menuPlacement="auto"
 menuPortalTarget={typeof document !== "undefined" ? document.body : null}
 menuPosition="fixed"
 isClearable
 />
 </div>

 {emailModalMode === "access" && (
 <label className="flex items-center space-x-2 cursor-pointer">
 <input
 type="checkbox"
 checked={emailFormData.isactive}
 onChange={(e) =>
 setEmailFormData((prev) => ({ ...prev, isactive: e.target.checked }))
 }
 className="h-4 w-4 text-ink-900 focus:ring-ink-900/10 border-ink-300 rounded"
 />
 <span className="text-sm text-ink-700">Active</span>
 </label>
 )}

 <PermissionsTreePicker
 value={emailFormData.permissions}
 onChange={(permissions) => setEmailFormData((prev) => ({ ...prev, permissions }))}
 groups={permissionsByTeam}
 />

 <div className="flex justify-end space-x-3 pt-4">
 <button
 type="button"
 onClick={() => setEmailModalMode(null)}
 className="px-4 py-2 text-sm font-medium text-ink-700 bg-cream-200 rounded-md hover:bg-ink-200"
 disabled={isSubmitting}
 >
 Cancel
 </button>
 <button
 type="submit"
 className="px-4 py-2 text-sm font-medium text-white bg-ink-900 rounded-md hover:bg-ink-800 disabled:opacity-50"
 disabled={isSubmitting}
 >
 {isSubmitting
 ? emailModalMode === "invite" ? "Sending..." : "Saving..."
 : emailModalMode === "invite" ? "Send Invite" : "Assign Access"}
 </button>
 </div>
 </form>
 </GenericModal>

 {/* View Permissions Modal */}
 <GenericModal
 isOpen={!!viewPermissionsAdmin}
 onClose={() => setViewPermissionsAdmin(null)}
 title={`Permissions - ${viewPermissionsAdmin?.code || ""}`}
 size="medium"
 >
 {viewPermissionsAdmin && (() => {
 const cleanPerms = getCleanPermissions(viewPermissionsAdmin.permissions);
 return (
 <div>
 <p className="text-sm text-ink-500 mb-3">
 {cleanPerms.length} permission{cleanPerms.length !== 1 ? "s" : ""}
 </p>
 <div className="max-h-80 overflow-y-auto space-y-1">
 {permissionsByTeam.map((group) => {
 const matched = group.departments.filter((d) => cleanPerms.includes(d));
 if (matched.length === 0) return null;
 return (
 <div key={group.team} className="mb-2">
 <div className="text-xs font-semibold text-ink-500 uppercase tracking-wide px-2 py-1 bg-cream rounded">
 {group.team}
 </div>
 <div className="mt-1 space-y-0.5">
 {matched.map((perm) => (
 <div key={perm} className="px-3 py-1.5 text-sm text-ink-700">
 {perm}
 </div>
 ))}
 </div>
 </div>
 );
 })}
 </div>
 </div>
 );
 })()}
 </GenericModal>
 </div>
 );
};
