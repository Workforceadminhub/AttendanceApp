import { DEFAULT_ABSENT_REASONS, DEFAULT_ATTENDANCE_STATUSES } from "../services/attendance";
import { distanceBetween, getGeofence } from "./location";
import { getMockState, getScenario, getSubmittedRecord, setSubmittedRecord } from "./scenarios";

/**
 * Mock routes for the worker self-service contract
 * (docs/api/worker-self-service-contract.md). Delete a route here once the
 * backend serves it on the dev stage.
 */

export const MOCK_TOKEN = "mock.worker";

export const MOCK_USER = {
  id: "usr_mock_001",
  workerId: "wrk_mock_001",
  firstname: "Adaeze",
  lastname: "Okafor",
  fullname: "Adaeze Okafor",
  email: "adaeze.okafor@example.com",
  department: "Media",
  team: "Technical",
  permissionLevel: "WORKER",
};

/** Same shape apiRequest throws, so screens handle mocks and real errors alike. */
export function fail(status, code, message, extra = {}) {
  const error = new Error(message);
  error.status = status;
  error.responseData = { message, code, ...extra };
  return error;
}

const pad = (n) => String(n).padStart(2, "0");
const toIsoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Lagos has no daylight saving, so a fixed +01:00 offset is always right. */
const lagos = (isoDate, time) => `${isoDate}T${time}:00+01:00`;

/** The Sunday on or after today. */
function upcomingSunday(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  return d;
}

export const DEFAULT_SCHEDULE = { opensAt: "07:00", closesAt: "14:00" };

/** The current session. A manual open or close from the settings screen wins over the scenario. */
export function buildSession(now = new Date()) {
  const { session } = getScenario();
  if (session === "none") return null;
  const date = toIsoDate(upcomingSunday(now));
  const schedule = getMockState("settings")?.schedule ?? DEFAULT_SCHEDULE;
  return {
    id: `ses_${date}`,
    date,
    opensAt: lagos(date, schedule.opensAt),
    closesAt: lagos(date, schedule.closesAt),
    state: getMockState("override") ?? session,
    myRecord: getSubmittedRecord(),
  };
}

/** A believable year: mostly Present, some Online and Absent, a few unmarked. */
function buildHistory(year, now = new Date()) {
  if (getScenario().history === "empty") return [];
  const records = [];
  const cutoff = upcomingSunday(now);
  const d = new Date(year, 0, 1);
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  for (let i = 0; d < cutoff && d.getFullYear() === year; i += 1, d.setDate(d.getDate() + 7)) {
    if (i % 11 === 7) continue; // unmarked Sunday
    const date = toIsoDate(d);
    let status = "Present";
    let reason = null;
    if (i % 6 === 4) status = "Online";
    if (i % 9 === 5) {
      status = "Absent";
      reason = DEFAULT_ABSENT_REASONS[i % DEFAULT_ABSENT_REASONS.length];
    }
    records.push({
      id: `att_${date}`,
      sessionId: `ses_${date}`,
      date,
      status,
      reason,
      source: i % 5 === 0 ? "hod" : "self",
      markedAt: lagos(date, `09:${pad(10 + (i % 40))}`),
    });
  }
  return records.reverse();
}

function summarise(records) {
  const count = (status) => records.filter((r) => r.status === status).length;
  return {
    marked: records.length,
    present: count("Present"),
    absent: count("Absent"),
    online: count("Online"),
  };
}

function assertActiveAccount() {
  if (getScenario().account === "suspended") {
    throw fail(403, "ACCOUNT_SUSPENDED", "Your account is suspended. Contact your Head of Department.");
  }
}

function assertInvite() {
  const { activation } = getScenario();
  if (activation === "expired") throw fail(410, "INVITE_EXPIRED", "This invitation has expired.");
  if (activation === "used") throw fail(409, "INVITE_USED", "This invitation has already been used.");
  if (activation === "invalid") throw fail(404, "INVITE_INVALID", "This invitation link is not valid.");
  if (activation === "suspended") {
    throw fail(403, "ACCOUNT_SUSPENDED", "Your account is suspended. Contact your Head of Department.");
  }
}

/** The signed-in user as the app stored it, or null. */
export function mockSessionUser() {
  try {
    return JSON.parse(sessionStorage.getItem("authUser") || "null");
  } catch {
    return null;
  }
}

export const isMockSession = () => sessionStorage.getItem("accessToken") === MOCK_TOKEN;

export const workerSelfServiceRoutes = [
  {
    method: "GET",
    pattern: /^\/api\/hub\/activation\/[^/]+$/,
    handler: () => {
      assertInvite();
      const { firstname, lastname, department } = MOCK_USER;
      return {
        success: true,
        data: {
          worker: { firstname, lastname, department, email: "a*****@example.com" },
          expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
        },
      };
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/hub\/activation\/[^/]+$/,
    handler: () => {
      assertInvite();
      return {
        success: true,
        data: { accessToken: MOCK_TOKEN, permissionLevel: "WORKER", user: MOCK_USER },
      };
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/hub\/me\/attendance\/session$/,
    handler: () => {
      assertActiveAccount();
      return { success: true, data: { session: buildSession() } };
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/hub\/me\/attendance$/,
    handler: ({ data }) => {
      assertActiveAccount();
      const year = Number(data?.year) || new Date().getFullYear();
      const submitted = getSubmittedRecord();
      const records = [
        ...(submitted && submitted.date.startsWith(String(year)) ? [submitted] : []),
        ...buildHistory(year),
      ];
      return { success: true, data: { year, summary: summarise(records), records } };
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/hub\/me\/attendance$/,
    handler: ({ data }) => {
      assertActiveAccount();
      const { submit } = getScenario();
      if (submit === "offline") throw new Error("Network Error");
      if (submit === "server_error") throw fail(500, undefined, "Something went wrong. Please try again.");

      const session = buildSession();
      if (!session || session.state === "not_open") {
        throw fail(409, "SESSION_NOT_OPEN", "Attendance is not open yet.");
      }
      if (submit === "session_closed" || session.state === "closed") {
        throw fail(409, "SESSION_CLOSED", "Attendance has closed for this Sunday.");
      }
      const existing =
        getSubmittedRecord() ??
        (submit === "already_marked"
          ? {
              id: `att_${session.date}`,
              sessionId: session.id,
              date: session.date,
              status: "Present",
              reason: null,
              source: "hod",
              markedAt: new Date().toISOString(),
            }
          : null);
      if (existing) {
        setSubmittedRecord(existing);
        throw fail(409, "ALREADY_MARKED", "Your attendance is already recorded for this Sunday.", {
          record: existing,
        });
      }
      if (data?.status === "Absent" && !String(data?.reason ?? "").trim()) {
        throw fail(422, "REASON_REQUIRED", "Select a reason for being absent.");
      }

      if (data?.status === "Present") {
        const location = data.location;
        if (!location) throw fail(422, "LOCATION_REQUIRED", "Location is required to mark Present.");
        const geofence = getGeofence();
        if (location.accuracyMeters > geofence.maxAccuracyMeters) {
          throw fail(422, "LOCATION_ACCURACY_LOW", "Your location is not precise enough.", {
            accuracyMeters: Math.round(location.accuracyMeters),
            requiredAccuracyMeters: geofence.maxAccuracyMeters,
          });
        }
        const distanceMeters = Math.round(distanceBetween(location, geofence));
        if (distanceMeters > geofence.radiusMeters) {
          throw fail(422, "OUTSIDE_GEOFENCE", "You are not at church.", { distanceMeters });
        }
      }

      const record = {
        id: `att_${session.date}`,
        sessionId: session.id,
        date: session.date,
        status: data.status,
        reason: data.status === "Absent" ? data.reason : null,
        source: "self",
        markedAt: new Date().toISOString(),
      };
      setSubmittedRecord(record);
      return { success: true, data: { record } };
    },
  },
  {
    // Exists on the real API, but a mock session has no real token to call it with.
    method: "GET",
    pattern: /^\/api\/hub\/attendance\/options$/,
    when: isMockSession,
    handler: () => ({
      success: true,
      data: { statuses: DEFAULT_ATTENDANCE_STATUSES, reasons: DEFAULT_ABSENT_REASONS },
    }),
  },
];
