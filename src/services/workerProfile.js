import { z } from "zod";
import { hubGet, hubPatch } from "./hub/client";
import { isoDateTime, parse } from "./workerSelf";

/**
 * A worker's own profile and their department's member list.
 * The schemas are the contract (docs/api/worker-self-service-contract.md).
 */

export const PROFILE_ERROR = {
  PROFILE_LOCKED: "PROFILE_LOCKED", // 409, body also carries { lockedUntil }
};

export const profileSchema = z.object({
  firstname: z.string(),
  lastname: z.string(),
  email: z.string(),
  department: z.string(),
  team: z.string().nullable(),
  birthdate: z.string().nullable(),
  phonenumber: z.string().nullable(),
  address: z.string().nullable(),
  /** Null while the worker may edit. Set for three months after each save. */
  lockedUntil: isoDateTime.nullable(),
});

/** The only fields a worker may change. Everything else is the admins'. */
export const profileUpdateSchema = z.object({
  phonenumber: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ]{7,16}$/, "Enter a valid phone number"),
  address: z.string().trim().min(1, "Enter your address").max(200, "Keep it under 200 characters"),
});

/** Own department, names only. */
export const myDepartmentSchema = z.object({
  department: z.string(),
  members: z.array(z.object({ firstname: z.string(), lastname: z.string() })),
});

export async function fetchMyProfile() {
  const res = await hubGet("/me/profile");
  return parse(profileSchema, res, "GET /me/profile");
}

export async function updateMyProfile(body) {
  const res = await hubPatch("/me/profile", profileUpdateSchema.parse(body));
  return parse(profileSchema, res, "PATCH /me/profile");
}

export async function fetchMyDepartment() {
  const res = await hubGet("/me/department");
  return parse(myDepartmentSchema, res, "GET /me/department");
}
