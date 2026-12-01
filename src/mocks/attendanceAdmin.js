import { MOCK_GEOFENCE } from "./location";
import { getMockState, getScenario, setMockState } from "./scenarios";
import { DEFAULT_SCHEDULE, buildSession, fail, mockSessionUser } from "./workerSelfService";

/**
 * Mock routes for attendance settings, the manual open and close, how each
 * record was marked, and corrections
 * (docs/api/worker-self-service-contract.md).
 */

const isSuperAdmin = () => mockSessionUser()?.permissionLevel === "SUPER_ADMIN";

function assertSuperAdmin() {
  if (!isSuperAdmin()) throw fail(403, "SETTINGS_NOT_ALLOWED", "Only a Super Admin can do this.");
}

const settings = () => getMockState("settings") ?? { geofence: MOCK_GEOFENCE, schedule: DEFAULT_SCHEDULE };

function control() {
  const session = buildSession();
  if (!session) return { session: null, override: null };
  const { myRecord: _mine, ...rest } = session;
  return { session: rest, override: getMockState("override") };
}

function hash(text) {
  let h = 0;
  for (const ch of String(text)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** Most workers mark themselves and pass, a few are marked for them, one in twelve is flagged. */
function detail(workerId, date) {
  const corrected = getMockState("corrections", {})[`${date}:${workerId}`];
  const n = hash(workerId);
  const source = corrected ? corrected.source : ["self", "self", "self", "hod", "self", "admin"][n % 6];
  const self = source === "self";
  const flagged = self && n % 12 === 4;
  return {
    workerId,
    source,
    markedAt: `${date}T09:${String(10 + (n % 45)).padStart(2, "0")}:00+01:00`,
    location: self ? { result: "pass", distanceMeters: flagged ? 3 : 20 + (n % 110) } : null,
    flaggedForReview: flagged,
    correction: corrected?.correction ?? null,
  };
}

export const attendanceAdminRoutes = [
  {
    method: "GET",
    pattern: /^\/api\/hub\/attendance\/settings$/,
    handler: () => {
      assertSuperAdmin();
      return { success: true, data: settings() };
    },
  },
  {
    method: "PUT",
    pattern: /^\/api\/hub\/attendance\/settings$/,
    handler: ({ data }) => {
      assertSuperAdmin();
      if (getScenario().settings === "server_error") {
        throw fail(500, undefined, "Something went wrong. Please try again.");
      }
      const next = { geofence: data.geofence, schedule: data.schedule };
      setMockState("settings", next);
      return { success: true, data: next };
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/hub\/attendance\/session$/,
    handler: () => {
      assertSuperAdmin();
      return { success: true, data: control() };
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/hub\/attendance\/session\/override$/,
    handler: ({ data }) => {
      assertSuperAdmin();
      if (!buildSession()) throw fail(404, "SESSION_NOT_FOUND", "There is no session to change.");
      setMockState("override", data?.state ?? null);
      return { success: true, data: control() };
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/hub\/attendance\/records\/lookup$/,
    handler: ({ data }) => {
      if (getScenario().records === "error") {
        throw fail(500, undefined, "Something went wrong. Please try again.");
      }
      const ids = Array.isArray(data?.workerIds) ? data.workerIds.map(String) : [];
      return { success: true, data: { records: ids.map((id) => detail(id, data.date)) } };
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/hub\/attendance\/corrections$/,
    handler: ({ data }) => {
      const { correction } = getScenario();
      if (correction === "forbidden") {
        throw fail(403, "CORRECTION_NOT_ALLOWED", "You cannot correct this record.");
      }
      if (correction === "closed" && !isSuperAdmin()) {
        throw fail(409, "SESSION_CLOSED", "Attendance has closed. Only a Super Admin can correct it now.");
      }
      if (!String(data?.note ?? "").trim()) throw fail(422, "NOTE_REQUIRED", "A note is required.");
      if (data.status === "Absent" && !String(data.reason ?? "").trim()) {
        throw fail(422, "REASON_REQUIRED", "Select a reason for being absent.");
      }
      const user = mockSessionUser();
      const key = `${data.date}:${data.workerId}`;
      const before = detail(String(data.workerId), data.date);
      const entry = {
        source: before.source,
        correction: {
          by: user?.fullname || [user?.firstname, user?.lastname].filter(Boolean).join(" ") || "Admin",
          at: new Date().toISOString(),
          note: data.note,
          // The real server knows the status it is replacing. The mock can only guess.
          from: before.correction?.to ?? (data.status === "Present" ? "Absent" : "Present"),
          to: data.status,
        },
      };
      setMockState("corrections", { ...getMockState("corrections", {}), [key]: entry });
      return { success: true, data: { record: detail(String(data.workerId), data.date) } };
    },
  },
];
