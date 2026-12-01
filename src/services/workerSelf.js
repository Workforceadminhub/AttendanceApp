import { z } from "zod";
import { ulid } from "ulid";
import { hubGet, hubPost } from "./hub/client";

/**
 * Worker self-service API: account activation and a worker's own attendance.
 *
 * The schemas here are the contract with the backend (mirrored in
 * docs/api/worker-self-service-contract.md). Every response is parsed, so a
 * backend that drifts from the contract fails loudly here, not in a screen.
 */

// ── Error codes (response body: { message, code }) ─────────────────
export const WORKER_ERROR = {
  INVITE_INVALID: "INVITE_INVALID", // 404
  INVITE_EXPIRED: "INVITE_EXPIRED", // 410
  INVITE_USED: "INVITE_USED", // 409
  ACCOUNT_SUSPENDED: "ACCOUNT_SUSPENDED", // 403
  ALREADY_MARKED: "ALREADY_MARKED", // 409, body also carries { record }
  SESSION_NOT_OPEN: "SESSION_NOT_OPEN", // 409
  SESSION_CLOSED: "SESSION_CLOSED", // 409
  REASON_REQUIRED: "REASON_REQUIRED", // 422
  LOCATION_REQUIRED: "LOCATION_REQUIRED", // 422
  LOCATION_ACCURACY_LOW: "LOCATION_ACCURACY_LOW", // 422, body also carries { accuracyMeters, requiredAccuracyMeters }
  OUTSIDE_GEOFENCE: "OUTSIDE_GEOFENCE", // 422, body also carries { distanceMeters }
};

/** The backend error code on an error thrown by apiRequest, if any. */
export const getErrorCode = (error) => error?.responseData?.code ?? null;

/** No HTTP status means the request never reached the server. */
export const isNetworkError = (error) => Boolean(error) && !error.status;

// ── Shared shapes ──────────────────────────────────────────────────
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");
export const isoDateTime = z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Expected ISO date-time");

export const attendanceStatusSchema = z.enum(["Present", "Absent", "Online"]);
export const attendanceSourceSchema = z.enum(["self", "hod", "admin"]);

export const attendanceRecordSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  date: isoDate,
  status: attendanceStatusSchema,
  reason: z.string().nullable(),
  source: attendanceSourceSchema,
  markedAt: isoDateTime,
});

export const attendanceSessionSchema = z.object({
  id: z.string(),
  date: isoDate,
  opensAt: isoDateTime,
  closesAt: isoDateTime,
  state: z.enum(["not_open", "open", "closed"]),
  myRecord: attendanceRecordSchema.nullable(),
});

// ── Responses ──────────────────────────────────────────────────────
export const activationInviteSchema = z.object({
  worker: z.object({
    firstname: z.string(),
    lastname: z.string(),
    email: z.string(),
    department: z.string(),
  }),
  expiresAt: isoDateTime,
});

export const activationResultSchema = z.object({
  accessToken: z.string().min(1),
  permissionLevel: z.literal("WORKER"),
  user: z.looseObject({
    id: z.string(),
    workerId: z.string(),
    firstname: z.string(),
    lastname: z.string(),
    email: z.string(),
    department: z.string(),
  }),
});

export const currentSessionSchema = z.object({
  session: attendanceSessionSchema.nullable(),
});

export const attendanceHistorySchema = z.object({
  year: z.number().int(),
  summary: z.object({
    marked: z.number().int(),
    present: z.number().int(),
    absent: z.number().int(),
    online: z.number().int(),
  }),
  records: z.array(attendanceRecordSchema),
});

export const markAttendanceResultSchema = z.object({
  record: attendanceRecordSchema,
});

// ── Requests ───────────────────────────────────────────────────────
const password = z.string().min(8, "Password must be at least 8 characters");

export const activateRequestSchema = z.object({ password });

/** One device reading. The backend checks it against the geofence and keeps only the result. */
export const locationReadingSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().nonnegative(),
  capturedAt: isoDateTime,
});

/** Present needs a location reading, Absent a reason, Online neither. */
export const markAttendanceRequestSchema = z.discriminatedUnion("status", [
  z.object({
    sessionId: z.string().min(1),
    status: z.literal("Present"),
    location: locationReadingSchema,
    clientRequestId: z.string().min(1),
  }),
  z.object({
    sessionId: z.string().min(1),
    status: z.literal("Absent"),
    reason: z.string().trim().min(1, "Select a reason"),
    clientRequestId: z.string().min(1),
  }),
  z.object({
    sessionId: z.string().min(1),
    status: z.literal("Online"),
    clientRequestId: z.string().min(1),
  }),
]);

// ── Helpers ────────────────────────────────────────────────────────
export function parse(schema, response, label) {
  const payload =
    response?.data && typeof response.data === "object" && !Array.isArray(response.data)
      ? response.data
      : response;
  const result = schema.safeParse(payload);
  if (!result.success) {
    if (process.env.NODE_ENV !== "production") {
      console.error(`[contract] ${label} response does not match the contract`, result.error.issues);
    }
    throw new Error("We could not read the server response. Please try again.");
  }
  return result.data;
}

/** One id per attempt. Reuse it on retry so the backend can de-duplicate. */
export const newClientRequestId = () => ulid();

// ── Activation (public) ────────────────────────────────────────────
export async function fetchActivationInvite(token) {
  const res = await hubGet(`/activation/${encodeURIComponent(token)}`, undefined, undefined, false);
  return parse(activationInviteSchema, res, "GET /activation/:token");
}

export async function activateAccount(token, body) {
  const payload = activateRequestSchema.parse(body);
  const res = await hubPost(`/activation/${encodeURIComponent(token)}`, payload, undefined, false);
  return parse(activationResultSchema, res, "POST /activation/:token");
}

// ── My attendance (signed-in worker) ───────────────────────────────
export async function fetchCurrentSession() {
  const res = await hubGet("/me/attendance/session");
  return parse(currentSessionSchema, res, "GET /me/attendance/session").session;
}

export async function fetchMyAttendance(year) {
  const res = await hubGet("/me/attendance", { year });
  return parse(attendanceHistorySchema, res, "GET /me/attendance");
}

export async function markMyAttendance(body) {
  const payload = markAttendanceRequestSchema.parse(body);
  const res = await hubPost("/me/attendance", payload);
  return parse(markAttendanceResultSchema, res, "POST /me/attendance").record;
}
