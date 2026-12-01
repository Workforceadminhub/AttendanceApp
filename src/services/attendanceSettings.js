import { z } from "zod";
import { hubGet, hubPost, hubPut } from "./hub/client";
import { attendanceSessionSchema, parse } from "./workerSelf";

/**
 * Worker attendance settings: the church geofence, the weekly opening hours
 * and a manual open or close of the current session. Super Admin only.
 * The schemas are the contract (docs/api/worker-self-service-contract.md).
 */

export const SETTINGS_ERROR = {
  SETTINGS_NOT_ALLOWED: "SETTINGS_NOT_ALLOWED", // 403, caller is not a Super Admin
  SESSION_NOT_FOUND: "SESSION_NOT_FOUND", // 404, no session to open or close
};

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time");

export const attendanceSettingsSchema = z
  .object({
    geofence: z.object({
      latitude: z.number().min(-90, "Between -90 and 90").max(90, "Between -90 and 90"),
      longitude: z.number().min(-180, "Between -180 and 180").max(180, "Between -180 and 180"),
      radiusMeters: z.number().int().min(20, "At least 20 m").max(2000, "At most 2000 m"),
      maxAccuracyMeters: z.number().int().min(10, "At least 10 m").max(500, "At most 500 m"),
    }),
    /** Sunday hours, Africa/Lagos, 24-hour HH:mm. */
    schedule: z.object({ opensAt: time, closesAt: time }),
  })
  .refine((value) => value.schedule.opensAt < value.schedule.closesAt, {
    path: ["schedule", "closesAt"],
    message: "Closing must be after opening",
  });

/** The current session without the caller's own record, plus any manual override in force. */
export const sessionControlSchema = z.object({
  session: attendanceSessionSchema.omit({ myRecord: true }).nullable(),
  override: z.enum(["open", "closed"]).nullable(),
});

export async function fetchAttendanceSettings() {
  const res = await hubGet("/attendance/settings");
  return parse(attendanceSettingsSchema, res, "GET /attendance/settings");
}

export async function saveAttendanceSettings(body) {
  const res = await hubPut("/attendance/settings", attendanceSettingsSchema.parse(body));
  return parse(attendanceSettingsSchema, res, "PUT /attendance/settings");
}

export async function fetchSessionControl() {
  const res = await hubGet("/attendance/session");
  return parse(sessionControlSchema, res, "GET /attendance/session");
}

/** `state`: "open", "closed", or null to go back to the scheduled hours. */
export async function overrideSession(state) {
  const res = await hubPost("/attendance/session/override", { state });
  return parse(sessionControlSchema, res, "POST /attendance/session/override");
}
