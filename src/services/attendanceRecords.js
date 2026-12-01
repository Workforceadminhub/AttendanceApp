import { z } from "zod";
import { hubPost } from "./hub/client";
import { attendanceSourceSchema, attendanceStatusSchema, isoDateTime, parse } from "./workerSelf";

/**
 * How each attendance record was made, and corrections to it.
 * The schemas are the contract (docs/api/worker-self-service-contract.md).
 */

export const RECORD_ERROR = {
  CORRECTION_NOT_ALLOWED: "CORRECTION_NOT_ALLOWED", // 403, role or scope
  SESSION_CLOSED: "SESSION_CLOSED", // 409, only a Super Admin may correct after close
  NOTE_REQUIRED: "NOTE_REQUIRED", // 422
  REASON_REQUIRED: "REASON_REQUIRED", // 422
};

export const recordDetailSchema = z.object({
  workerId: z.string(),
  source: attendanceSourceSchema,
  markedAt: isoDateTime,
  /** Only for a self-marked Present. The server keeps the result, never the coordinates. */
  location: z
    .object({ result: z.enum(["pass", "fail"]), distanceMeters: z.number().int().nonnegative() })
    .nullable(),
  /** The server suspects a faked location. */
  flaggedForReview: z.boolean(),
  /** The latest correction, if the record was ever corrected. */
  correction: z
    .object({
      by: z.string(),
      at: isoDateTime,
      note: z.string(),
      from: attendanceStatusSchema,
      to: attendanceStatusSchema,
    })
    .nullable(),
});

const lookupRequest = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  workerIds: z.array(z.string().min(1)).min(1).max(500),
});

export const correctionRequestSchema = z
  .object({
    workerId: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    status: attendanceStatusSchema,
    reason: z.string().trim().nullable(),
    note: z.string().trim().min(1, "Say why you are correcting this").max(300, "Keep it under 300 characters"),
  })
  .refine((value) => value.status !== "Absent" || Boolean(value.reason), {
    path: ["reason"],
    message: "Select a reason",
  });

/** Workers without a record for that date are left out of the answer. */
export async function lookupAttendanceRecords(date, workerIds) {
  const res = await hubPost("/attendance/records/lookup", lookupRequest.parse({ date, workerIds }));
  return parse(z.object({ records: z.array(recordDetailSchema) }), res, "POST /attendance/records/lookup")
    .records;
}

export async function correctAttendance(body) {
  const res = await hubPost("/attendance/corrections", correctionRequestSchema.parse(body));
  return parse(z.object({ record: recordDetailSchema }), res, "POST /attendance/corrections").record;
}
