import { beforeEach, describe, expect, it } from "vitest";
import { findMock } from "./index";
import { resetMocks, setScenario } from "./scenarios";
import { accountLookupSchema, inviteResultSchema } from "../services/workerAccounts";

const call = (endpoint, data) => findMock("POST", endpoint, { latency: 0 })({ data });
const LOOKUP = "/api/hub/worker-accounts/lookup";
const INVITE = "/api/hub/worker-accounts/invite";
const ids = Array.from({ length: 40 }, (_, i) => String(1000 + i));

beforeEach(() => {
  sessionStorage.clear();
  resetMocks();
});

describe("worker account mocks match the contract", () => {
  it("returns one account per requested worker, in every status", async () => {
    const res = await call(LOOKUP, { workerIds: ids });
    const parsed = accountLookupSchema.parse(res.data);
    expect(parsed.accounts.map((a) => a.workerId)).toEqual(ids);
    expect(new Set(parsed.accounts.map((a) => a.status))).toEqual(
      new Set(["not_invited", "invited", "expired", "active", "suspended"])
    );
  });

  it("can start with nobody invited", async () => {
    setScenario({ accounts: "none" });
    const res = await call(LOOKUP, { workerIds: ids });
    expect(res.data.accounts.every((a) => a.status === "not_invited")).toBe(true);
  });

  it("invites, skips active and suspended accounts, and remembers the result", async () => {
    const before = (await call(LOOKUP, { workerIds: ids })).data.accounts;
    const res = await call(INVITE, { workerIds: ids });
    const { results } = inviteResultSchema.parse(res.data);

    results.forEach((result, index) => {
      const was = before[index].status;
      if (was === "active") expect(result).toMatchObject({ outcome: "skipped", reason: "ALREADY_ACTIVE" });
      else if (was === "suspended") expect(result).toMatchObject({ outcome: "skipped", reason: "SUSPENDED" });
      else expect(result).toMatchObject({ outcome: "sent", reason: null, account: { status: "invited" } });
    });

    const after = (await call(LOOKUP, { workerIds: ids })).data.accounts;
    expect(after.some((a) => a.status === "not_invited" || a.status === "expired")).toBe(false);
  });

  it("reports workers skipped for having no email", async () => {
    setScenario({ accounts: "none", invite: "some_skipped" });
    const { results } = (await call(INVITE, { workerIds: ["1", "2"] })).data;
    expect(results.map((r) => [r.outcome, r.reason])).toEqual([
      ["sent", null],
      ["skipped", "NO_EMAIL"],
    ]);
  });

  it("rejects a caller who may not invite", async () => {
    setScenario({ invite: "forbidden" });
    await expect(call(INVITE, { workerIds: ["1"] })).rejects.toMatchObject({
      status: 403,
      responseData: { code: "INVITE_NOT_ALLOWED" },
    });
  });
});
