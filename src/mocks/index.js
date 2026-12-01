import { attendanceAdminRoutes } from "./attendanceAdmin";
import { workerAccountRoutes } from "./workerAccounts";
import { workerContentRoutes } from "./workerContent";
import { workerProfileRoutes } from "./workerProfile";
import { workerRoleRoutes } from "./workerRoles";
import { workerSelfServiceRoutes } from "./workerSelfService";
import { workspaceRoutes } from "./workspaces";

/**
 * Mock layer for endpoints the backend has not shipped yet. apiRequest loads
 * this file only when REACT_APP_USE_MOCKS is "true", so it never reaches a
 * production bundle. Anything without a route here goes to the real API.
 */
const routes = [
  ...workerSelfServiceRoutes,
  ...workerAccountRoutes,
  ...workspaceRoutes,
  ...workerProfileRoutes,
  ...workerContentRoutes,
  ...attendanceAdminRoutes,
  ...workerRoleRoutes,
];

const LATENCY_MS = 350;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Returns an async responder for a mocked endpoint, or null to use the real API. */
export function findMock(method, endpoint, { latency = LATENCY_MS } = {}) {
  const verb = String(method).toUpperCase();
  const path = String(endpoint).split("?")[0];
  const route = routes.find(
    (r) => r.method === verb && r.pattern.test(path) && (!r.when || r.when())
  );
  if (!route) return null;
  return async (request) => {
    if (latency > 0) await wait(latency);
    // `match` carries the pattern's capture groups, e.g. an id in the path.
    return route.handler({ ...request, match: path.match(route.pattern) });
  };
}
