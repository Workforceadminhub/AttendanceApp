import { getAccountOverrides, getScenario, setAccountOverride } from "./scenarios";
import { fail } from "./workerSelfService";

/**
 * Mock routes for worker accounts and invitations
 * (docs/api/worker-self-service-contract.md). The directory itself is real
 * data, so status is derived from each worker id and then remembered once an
 * invite is sent. Delete a route here once the backend serves it.
 */

export const INVITE_VALID_HOURS = 72;
const HOUR = 60 * 60 * 1000;
const MIXED = [
  "not_invited",
  "not_invited",
  "not_invited",
  "not_invited",
  "invited",
  "invited",
  "expired",
  "active",
  "active",
  "suspended",
];

function hash(text) {
  let h = 0;
  for (const ch of String(text)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

const iso = (ms) => new Date(ms).toISOString();

function build(workerId, status, now = Date.now()) {
  const account = { workerId, status, invitedAt: null, inviteExpiresAt: null, activatedAt: null };
  if (status === "invited") {
    account.invitedAt = iso(now - 5 * HOUR);
    account.inviteExpiresAt = iso(now + (INVITE_VALID_HOURS - 5) * HOUR);
  } else if (status === "expired") {
    account.invitedAt = iso(now - (INVITE_VALID_HOURS + 48) * HOUR);
    account.inviteExpiresAt = iso(now - 48 * HOUR);
  } else if (status === "active" || status === "suspended") {
    account.invitedAt = iso(now - 30 * 24 * HOUR);
    account.activatedAt = iso(now - 29 * 24 * HOUR);
  }
  return account;
}

export function mockAccount(workerId) {
  const id = String(workerId);
  const override = getAccountOverrides()[id];
  if (override) return override;
  const status = getScenario().accounts === "none" ? "not_invited" : MIXED[hash(id) % MIXED.length];
  return build(id, status);
}

const idsOf = (data) => (Array.isArray(data?.workerIds) ? data.workerIds.map(String) : []);

export const workerAccountRoutes = [
  {
    method: "POST",
    pattern: /^\/api\/hub\/worker-accounts\/lookup$/,
    handler: ({ data }) => {
      if (getScenario().accounts === "error") {
        throw fail(500, undefined, "Something went wrong. Please try again.");
      }
      return { success: true, data: { accounts: idsOf(data).map(mockAccount) } };
    },
  },
  {
    method: "POST",
    pattern: /^\/api\/hub\/worker-accounts\/invite$/,
    handler: ({ data }) => {
      const { invite } = getScenario();
      if (invite === "offline") throw new Error("Network Error");
      if (invite === "server_error") throw fail(500, undefined, "Something went wrong. Please try again.");
      if (invite === "forbidden") {
        throw fail(403, "INVITE_NOT_ALLOWED", "You do not have permission to send invitations.");
      }
      const now = Date.now();
      const results = idsOf(data).map((workerId, index) => {
        const current = mockAccount(workerId);
        const skip = (reason) => ({ workerId, outcome: "skipped", reason, account: current });
        if (current.status === "active") return skip("ALREADY_ACTIVE");
        if (current.status === "suspended") return skip("SUSPENDED");
        if (invite === "some_skipped" && index % 2 === 1) return skip("NO_EMAIL");
        const account = {
          ...current,
          status: "invited",
          invitedAt: iso(now),
          inviteExpiresAt: iso(now + INVITE_VALID_HOURS * HOUR),
        };
        setAccountOverride(account);
        return { workerId, outcome: "sent", reason: null, account };
      });
      return { success: true, data: { results } };
    },
  },
];
