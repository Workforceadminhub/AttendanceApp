import { beforeEach, describe, expect, it } from "vitest";
import { findMock } from "./index";
import { mockLocation } from "./location";
import { resetMocks, setScenario } from "./scenarios";
import { MOCK_TOKEN } from "./workerSelfService";
import {
  activationInviteSchema,
  activationResultSchema,
  attendanceHistorySchema,
  currentSessionSchema,
  markAttendanceRequestSchema,
  markAttendanceResultSchema,
} from "../services/workerSelf";

const call = (method, endpoint, data) => findMock(method, endpoint, { latency: 0 })({ data });

beforeEach(() => {
  sessionStorage.clear();
  resetMocks();
});

describe("worker self-service mocks match the contract", () => {
  it("serves an activation invite and an activation result", async () => {
    const invite = await call("GET", "/api/hub/activation/abc");
    expect(activationInviteSchema.safeParse(invite.data).success).toBe(true);

    const result = await call("POST", "/api/hub/activation/abc", { password: "Str0ng!Passw0rd" });
    expect(activationResultSchema.safeParse(result.data).success).toBe(true);
  });

  it.each([
    ["expired", 410, "INVITE_EXPIRED"],
    ["used", 409, "INVITE_USED"],
    ["invalid", 404, "INVITE_INVALID"],
    ["suspended", 403, "ACCOUNT_SUSPENDED"],
  ])("rejects a %s invitation", async (activation, status, code) => {
    setScenario({ activation });
    await expect(call("GET", "/api/hub/activation/abc")).rejects.toMatchObject({
      status,
      responseData: { code },
    });
  });

  it.each(["open", "not_open", "closed", "none"])("serves a %s session", async (session) => {
    setScenario({ session });
    const res = await call("GET", "/api/hub/me/attendance/session");
    expect(currentSessionSchema.safeParse(res.data).success).toBe(true);
    expect(res.data.session?.state ?? "none").toBe(session);
  });

  it("serves a year of history whose summary matches its records", async () => {
    const { data } = await call("GET", "/api/hub/me/attendance", { year: 2026 });
    expect(attendanceHistorySchema.safeParse(data).success).toBe(true);
    const { summary, records } = data;
    expect(summary.marked).toBe(records.length);
    expect(summary.present + summary.absent + summary.online).toBe(summary.marked);
  });

  it("saves a submission once, then reports it as already marked", async () => {
    const body = { sessionId: "ses", status: "Online", clientRequestId: "req_1" };
    const first = await call("POST", "/api/hub/me/attendance", body);
    expect(markAttendanceResultSchema.safeParse(first.data).success).toBe(true);
    expect(first.data.record).toMatchObject({ status: "Online", reason: null, source: "self" });

    const session = await call("GET", "/api/hub/me/attendance/session");
    expect(session.data.session.myRecord).toEqual(first.data.record);

    await expect(call("POST", "/api/hub/me/attendance", body)).rejects.toMatchObject({
      status: 409,
      responseData: { code: "ALREADY_MARKED", record: first.data.record },
    });
  });

  it("fails without a status when there is no connection", async () => {
    setScenario({ submit: "offline" });
    const error = await call("POST", "/api/hub/me/attendance", {}).catch((e) => e);
    expect(error.status).toBeUndefined();
  });

  it("blocks a suspended worker", async () => {
    setScenario({ account: "suspended" });
    await expect(call("GET", "/api/hub/me/attendance/session")).rejects.toMatchObject({
      status: 403,
      responseData: { code: "ACCOUNT_SUSPENDED" },
    });
  });

  it("saves Present for a reading taken at church", async () => {
    const location = await mockLocation({ latency: 0 });
    const body = { sessionId: "ses", status: "Present", location, clientRequestId: "req_1" };
    expect(markAttendanceRequestSchema.safeParse(body).success).toBe(true);
    const { data } = await call("POST", "/api/hub/me/attendance", body);
    expect(data.record).toMatchObject({ status: "Present", reason: null, source: "self" });
  });

  it("refuses Present away from church and says how far", async () => {
    setScenario({ location: "outside" });
    const location = await mockLocation({ latency: 0 });
    const error = await call("POST", "/api/hub/me/attendance", {
      sessionId: "ses",
      status: "Present",
      location,
      clientRequestId: "req_1",
    }).catch((e) => e);
    expect(error).toMatchObject({ status: 422, responseData: { code: "OUTSIDE_GEOFENCE" } });
    expect(error.responseData.distanceMeters).toBeGreaterThan(1000);
    const session = await call("GET", "/api/hub/me/attendance/session");
    expect(session.data.session.myRecord).toBeNull();
  });

  it("refuses Present on a weak GPS reading", async () => {
    setScenario({ location: "low_accuracy" });
    const location = await mockLocation({ latency: 0 });
    await expect(
      call("POST", "/api/hub/me/attendance", { sessionId: "ses", status: "Present", location })
    ).rejects.toMatchObject({ status: 422, responseData: { code: "LOCATION_ACCURACY_LOW" } });
  });

  it("refuses Present with no location", async () => {
    await expect(
      call("POST", "/api/hub/me/attendance", { sessionId: "ses", status: "Present" })
    ).rejects.toMatchObject({ status: 422, responseData: { code: "LOCATION_REQUIRED" } });
  });

  it.each([
    ["denied", "PERMISSION_DENIED"],
    ["unavailable", "POSITION_UNAVAILABLE"],
    ["timeout", "TIMEOUT"],
  ])("fails the device reading when location is %s", async (location, locationCode) => {
    setScenario({ location });
    await expect(mockLocation({ latency: 0 })).rejects.toMatchObject({ locationCode });
  });

  it("hands over to the real device when asked", async () => {
    setScenario({ location: "device" });
    expect(await mockLocation({ latency: 0 })).toBeNull();
  });

  it("only mocks attendance options for a mock session", () => {
    expect(findMock("GET", "/api/hub/attendance/options")).toBeNull();
    sessionStorage.setItem("accessToken", MOCK_TOKEN);
    expect(findMock("GET", "/api/hub/attendance/options")).not.toBeNull();
  });

  it("leaves unmocked endpoints to the real API", () => {
    expect(findMock("GET", "/api/departments")).toBeNull();
    expect(findMock("POST", "/api/hub/auth/signin")).toBeNull();
  });
});

describe("markAttendanceRequestSchema", () => {
  const base = { sessionId: "ses", clientRequestId: "req" };

  it("requires a reason for Absent", () => {
    expect(markAttendanceRequestSchema.safeParse({ ...base, status: "Absent" }).success).toBe(false);
    expect(
      markAttendanceRequestSchema.safeParse({ ...base, status: "Absent", reason: "Work" }).success
    ).toBe(true);
  });

  it("accepts Online with no reason", () => {
    expect(markAttendanceRequestSchema.safeParse({ ...base, status: "Online" }).success).toBe(true);
  });

  it("requires a location reading for Present", () => {
    expect(markAttendanceRequestSchema.safeParse({ ...base, status: "Present" }).success).toBe(false);
    const location = { latitude: 6.5531, longitude: 3.3884, accuracyMeters: 12, capturedAt: "2026-12-06T09:00:00Z" };
    expect(markAttendanceRequestSchema.safeParse({ ...base, status: "Present", location }).success).toBe(true);
    expect(
      markAttendanceRequestSchema.safeParse({ ...base, status: "Present", location: { ...location, latitude: 120 } }).success
    ).toBe(false);
  });
});
