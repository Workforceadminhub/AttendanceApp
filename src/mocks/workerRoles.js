import { getMockState, getScenario, setMockState } from "./scenarios";
import { fail, mockSessionUser } from "./workerSelfService";

/**
 * Mock routes for a worker's leadership roles
 * (docs/api/worker-self-service-contract.md). Roles start empty and are
 * remembered for the browser session.
 */

const MAX_ROLES = 2;

function assertSuperAdmin() {
  const user = mockSessionUser();
  if (user?.permissionLevel !== "SUPER_ADMIN" || getScenario().roles === "forbidden") {
    throw fail(403, "ROLES_NOT_ALLOWED", "Only a Super Admin can change roles.");
  }
}

const rolesOf = (workerId) => getMockState("roles", {})[workerId] ?? [];

export const workerRoleRoutes = [
  {
    method: "GET",
    pattern: /^\/api\/hub\/workers\/([^/]+)\/roles$/,
    handler: ({ match }) => {
      const workerId = decodeURIComponent(match[1]);
      return { success: true, data: { workerId, roles: rolesOf(workerId) } };
    },
  },
  {
    method: "PUT",
    pattern: /^\/api\/hub\/workers\/([^/]+)\/roles$/,
    handler: ({ match, data }) => {
      assertSuperAdmin();
      const workerId = decodeURIComponent(match[1]);
      const roles = Array.isArray(data?.roles) ? data.roles : [];
      if (getScenario().roles === "no_account" && roles.length > 0) {
        throw fail(409, "NO_ACCOUNT", "This worker has not set up an account yet.");
      }
      if (roles.length > MAX_ROLES) throw fail(422, "ROLE_LIMIT", "A worker can hold two roles at most.");
      setMockState("roles", { ...getMockState("roles", {}), [workerId]: roles });
      return { success: true, data: { workerId, roles } };
    },
  },
];
