import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { workspaceLabel } from "../../hooks/useWorkspaces";
import { queryKeys } from "../../queries/queryKeys";
import { getErrorCode, isNetworkError } from "../../services/workerSelf";
import {
  MAX_LEADERSHIP_ROLES,
  ROLE_ERROR,
  ROLE_SCOPE,
  fetchWorkerRoles,
  saveWorkerRoles,
} from "../../services/workerRoles";

const MESSAGE = {
  [ROLE_ERROR.ROLES_NOT_ALLOWED]: "Only a Super Admin can change roles.",
  [ROLE_ERROR.ROLE_LIMIT]: "A worker can hold two roles at most.",
  [ROLE_ERROR.ROLE_SCOPE_INVALID]: "That department or team is not valid for this role.",
  [ROLE_ERROR.NO_ACCOUNT]: "This worker has not set up an account yet. Invite them first.",
};

const LEVELS = Object.keys(ROLE_SCOPE);
/** Options arrive as strings or { value, label }, sometimes with an "All" entry. */
const normalise = (options) =>
  options
    .map((option) => (typeof option === "string" ? { value: option, label: option } : option))
    .filter((option) => option?.value && String(option.value).toLowerCase() !== "all");
const sameRole = (a, b) => a.permissionLevel === b.permissionLevel && a.scope === b.scope;

/**
 * The leadership roles a worker holds on top of being a worker. Super Admin
 * only, so the parent renders it for no one else. Each change saves at once.
 */
export default function WorkerRolesCard({ workerId, departmentOptions = [], teamOptions = [] }) {
  const queryClient = useQueryClient();
  const id = String(workerId);
  const [level, setLevel] = useState("");
  const [scope, setScope] = useState("");

  const query = useQuery({
    queryKey: queryKeys.workerRoles(id),
    queryFn: () => fetchWorkerRoles(id),
    retry: false,
  });
  const save = useMutation({
    mutationFn: (roles) => saveWorkerRoles(id, roles),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.workerRoles(id), data);
      setLevel("");
      setScope("");
    },
    onError: (error) =>
      toast.error(
        isNetworkError(error)
          ? "No connection. Check your internet and try again."
          : MESSAGE[getErrorCode(error)] ?? "Could not save the roles. Try again."
      ),
  });

  // Nothing to show until the backend serves roles.
  if (query.isLoading || query.error) return null;

  const roles = query.data.roles;
  const scopeKind = level ? ROLE_SCOPE[level] : null;
  const scopeOptions = normalise(
    scopeKind === "department" ? departmentOptions : scopeKind === "team" ? teamOptions : []
  );
  const next = level ? { permissionLevel: level, scope: scopeKind ? scope || null : null } : null;
  const canAdd =
    Boolean(next) && (!scopeKind || Boolean(scope)) && !roles.some((role) => sameRole(role, next));

  return (
    <section aria-labelledby="worker-roles-title" className="border-t border-ink-200 pt-6">
      <h2 id="worker-roles-title" className="text-lg font-semibold text-ink-900">
        Leadership roles
      </h2>
      {roles.length > 0 ? (
        <ul className="mt-3 divide-y divide-ink-200 border-y border-ink-200">
          {roles.map((role) => (
            <li
              key={`${role.permissionLevel}:${role.scope ?? ""}`}
              className="flex items-center justify-between gap-3 py-2"
            >
              <span className="min-w-0 break-words text-sm text-ink-900">{workspaceLabel(role)}</span>
              <button
                type="button"
                disabled={save.isPending}
                onClick={() => save.mutate(roles.filter((other) => !sameRole(other, role)))}
                aria-label={`Remove ${workspaceLabel(role)}`}
                className="qc-btn-ghost shrink-0 text-brick"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-ink-500">Worker only.</p>
      )}
      {roles.length < MAX_LEADERSHIP_ROLES && (
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <label htmlFor="role-level" className="qc-label">
              Role
            </label>
            <select
              id="role-level"
              value={level}
              onChange={(event) => {
                setLevel(event.target.value);
                setScope("");
              }}
              className="qc-input"
            >
              <option value="">Choose a role</option>
              {LEVELS.map((value) => (
                <option key={value} value={value}>
                  {workspaceLabel({ permissionLevel: value, scope: null })}
                </option>
              ))}
            </select>
          </div>
          {scopeKind && (
            <div>
              <label htmlFor="role-scope" className="qc-label">
                {scopeKind === "department" ? "Department" : "Team"}
              </label>
              <select
                id="role-scope"
                value={scope}
                onChange={(event) => setScope(event.target.value)}
                className="qc-input"
              >
                <option value="">Choose</option>
                {scopeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            type="button"
            disabled={!canAdd || save.isPending}
            onClick={() => save.mutate([...roles, next])}
            className="qc-btn-secondary sm:col-start-3"
          >
            {save.isPending ? "Saving…" : "Add role"}
          </button>
        </div>
      )}
    </section>
  );
}
