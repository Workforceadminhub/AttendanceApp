import { z } from "zod";
import { hubPost } from "./hub/client";
import { isoDateTime, parse } from "./workerSelf";

/**
 * Worker accounts API: account status on the directory, and invitations.
 *
 * The schemas here are the contract with the backend (mirrored in
 * docs/api/worker-self-service-contract.md).
 */

export const ACCOUNT_ERROR = {
  INVITE_NOT_ALLOWED: "INVITE_NOT_ALLOWED", // 403, the caller may not invite at all
};

/** Why one worker in an invite request was skipped. */
export const SKIP_REASON = {
  NO_EMAIL: "NO_EMAIL",
  ALREADY_ACTIVE: "ALREADY_ACTIVE",
  SUSPENDED: "SUSPENDED",
  NOT_ALLOWED: "NOT_ALLOWED", // outside the caller's scope
  NOT_FOUND: "NOT_FOUND",
};

/** Ids per request, for both endpoints. Longer lists are sent in chunks. */
export const ACCOUNT_BATCH_LIMIT = 200;

export const accountStatusSchema = z.enum(["not_invited", "invited", "expired", "active", "suspended"]);

export const workerAccountSchema = z.object({
  workerId: z.string(),
  status: accountStatusSchema,
  invitedAt: isoDateTime.nullable(),
  inviteExpiresAt: isoDateTime.nullable(),
  activatedAt: isoDateTime.nullable(),
});

export const accountLookupSchema = z.object({
  accounts: z.array(workerAccountSchema),
});

export const inviteResultSchema = z.object({
  results: z.array(
    z.object({
      workerId: z.string(),
      outcome: z.enum(["sent", "skipped"]),
      reason: z.enum(Object.values(SKIP_REASON)).nullable(),
      account: workerAccountSchema.nullable(),
    })
  ),
});

const workerIdsSchema = z.object({
  workerIds: z.array(z.string().min(1)).min(1).max(ACCOUNT_BATCH_LIMIT),
});

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Account status for the given workers. Returns a flat list of accounts. */
export async function lookupWorkerAccounts(workerIds) {
  const pages = await Promise.all(
    chunk(workerIds.map(String), ACCOUNT_BATCH_LIMIT).map(async (ids) => {
      const res = await hubPost("/worker-accounts/lookup", workerIdsSchema.parse({ workerIds: ids }));
      return parse(accountLookupSchema, res, "POST /worker-accounts/lookup").accounts;
    })
  );
  return pages.flat();
}

/**
 * Invite, or re-invite, the given workers. One call covers Invite, Resend and
 * bulk invite. Returns one result per worker.
 */
export async function inviteWorkers(workerIds) {
  const results = [];
  // One chunk at a time, so a failure part-way leaves a clear boundary.
  for (const ids of chunk(workerIds.map(String), ACCOUNT_BATCH_LIMIT)) {
    const res = await hubPost("/worker-accounts/invite", workerIdsSchema.parse({ workerIds: ids }));
    results.push(...parse(inviteResultSchema, res, "POST /worker-accounts/invite").results);
  }
  return results;
}
