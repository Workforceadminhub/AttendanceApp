import { getScenario } from "./scenarios";
import { MOCK_TOKEN, MOCK_USER, fail, isMockSession } from "./workerSelfService";

/**
 * Mock routes for workspaces (docs/api/worker-self-service-contract.md).
 *
 * The leadership workspace is whatever real session is signed in. Switching to
 * the Worker workspace sets it aside and signs in the mock worker, and
 * switching back restores it, so the real screens keep working.
 */

const LEADERSHIP_KEY = "mock:leadership";
const WORKER_ID = "ws_worker";
const LEADERSHIP_ID = "ws_leadership";

function readJson(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}

/** Remember the real session before the mock worker replaces it. */
export function stashLeadershipSession() {
  if (isMockSession()) return;
  const accessToken = sessionStorage.getItem("accessToken");
  const authUser = readJson("authUser");
  if (!accessToken || !authUser) return;
  sessionStorage.setItem(LEADERSHIP_KEY, JSON.stringify({ accessToken, authUser }));
}

export function clearLeadershipSession() {
  sessionStorage.removeItem(LEADERSHIP_KEY);
}

const SCOPELESS = new Set(["SUPER_ADMIN", "CHURCH_ADMIN"]);

function leadershipWorkspace(authUser) {
  const permissionLevel = authUser.permissionLevel || "HOD";
  const team = typeof authUser.team === "string" ? authUser.team : authUser.team?.name;
  const scope = SCOPELESS.has(permissionLevel) ? null : authUser.department || team || null;
  return { id: LEADERSHIP_ID, permissionLevel, scope };
}

const workerWorkspace = { id: WORKER_ID, permissionLevel: "WORKER", scope: MOCK_USER.department };

export const workspaceRoutes = [
  {
    method: "GET",
    pattern: /^\/api\/hub\/session\/workspaces$/,
    handler: () => {
      const asWorker = isMockSession();
      const leadership = asWorker ? readJson(LEADERSHIP_KEY)?.authUser : readJson("authUser");
      const single = getScenario().workspaces === "single";
      const workspaces = [];
      if (leadership && !(single && asWorker)) workspaces.push(leadershipWorkspace(leadership));
      if (asWorker || !single || !leadership) workspaces.push(workerWorkspace);
      return {
        success: true,
        data: { activeId: asWorker ? WORKER_ID : LEADERSHIP_ID, workspaces },
      };
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/hub\/session\/workspace$/,
    handler: ({ data }) => {
      if (getScenario().workspaces === "switch_fails") {
        throw fail(500, undefined, "Something went wrong. Please try again.");
      }
      if (data?.workspaceId === WORKER_ID) {
        stashLeadershipSession();
        return {
          success: true,
          data: { accessToken: MOCK_TOKEN, permissionLevel: "WORKER", user: MOCK_USER },
        };
      }
      const stashed = readJson(LEADERSHIP_KEY);
      if (data?.workspaceId === LEADERSHIP_ID && stashed) {
        return {
          success: true,
          data: {
            accessToken: stashed.accessToken,
            permissionLevel: stashed.authUser.permissionLevel || "HOD",
            user: stashed.authUser,
          },
        };
      }
      throw fail(404, "WORKSPACE_NOT_FOUND", "That workspace is not available on this account.");
    },
  },
  {
    // The mock worker has no real token, so the signed-in bootstrap is answered here.
    method: "GET",
    pattern: /^\/api\/hub\/rbac\/me$/,
    when: isMockSession,
    handler: () => ({
      success: true,
      data: {
        role: "WORKER",
        navigation: { dashboard: "hidden", trainings: "hidden", courses: "hidden", admin_panel: "hidden" },
        actions: {},
      },
    }),
  },
  {
    method: "GET",
    pattern: /^\/api\/departments$/,
    when: isMockSession,
    handler: () => ({ success: true, data: [] }),
  },
];
