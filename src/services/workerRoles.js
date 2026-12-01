import { z } from "zod";
import { hubGet, hubPut } from "./hub/client";
import { parse } from "./workerSelf";

/**
 * The leadership roles a worker holds on top of being a worker: none, one or
 * two. Super Admin only.
 * The schemas are the contract (docs/api/worker-self-service-contract.md).
 */

export const ROLE_ERROR = {
  ROLES_NOT_ALLOWED: "ROLES_NOT_ALLOWED", // 403, caller is not a Super Admin
  ROLE_LIMIT: "ROLE_LIMIT", // 422, more than two roles
  ROLE_SCOPE_INVALID: "ROLE_SCOPE_INVALID", // 422, unknown department or team, or a scope the role does not take
  NO_ACCOUNT: "NO_ACCOUNT", // 409, the worker has not activated an account
};

export const MAX_LEADERSHIP_ROLES = 2;

/** What each role covers, which decides what `scope` must name. */
export const ROLE_SCOPE = {
  HOD: "department",
  ASSISTANT_HOD: "department",
  SUB_TEAM_ADMIN: "team",
  TEAM_ADMIN: "team",
  CHURCH_ADMIN: null,
  SUPER_ADMIN: null,
};

export const leadershipLevelSchema = z.enum(Object.keys(ROLE_SCOPE));

export const leadershipRoleSchema = z
  .object({ permissionLevel: leadershipLevelSchema, scope: z.string().trim().min(1).nullable() })
  .refine((role) => (ROLE_SCOPE[role.permissionLevel] === null) === (role.scope === null), {
    path: ["scope"],
    message: "Choose what this role covers",
  });

export const workerRolesSchema = z.object({
  workerId: z.string(),
  roles: z.array(leadershipRoleSchema).max(MAX_LEADERSHIP_ROLES),
});

const updateRequest = z.object({
  roles: z.array(leadershipRoleSchema).max(MAX_LEADERSHIP_ROLES, "A worker can hold two roles at most"),
});

export async function fetchWorkerRoles(workerId) {
  const res = await hubGet(`/workers/${encodeURIComponent(workerId)}/roles`);
  return parse(workerRolesSchema, res, "GET /workers/:id/roles");
}

export async function saveWorkerRoles(workerId, roles) {
  const res = await hubPut(`/workers/${encodeURIComponent(workerId)}/roles`, updateRequest.parse({ roles }));
  return parse(workerRolesSchema, res, "PUT /workers/:id/roles");
}
