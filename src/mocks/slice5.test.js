import { beforeEach, describe, expect, it } from "vitest";
import { findMock } from "./index";
import { mockLocation } from "./location";
import { resetMocks, setScenario } from "./scenarios";
import { recordDetailSchema } from "../services/attendanceRecords";
import { attendanceSettingsSchema, sessionControlSchema } from "../services/attendanceSettings";
import { announcementSchema, sermonSchema } from "../services/workerContent";
import { myDepartmentSchema, profileSchema } from "../services/workerProfile";
import { workerRolesSchema } from "../services/workerRoles";

const call = (method, path, data) => findMock(method, path, { latency: 0 })({ data });
const failure = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return { status: error.status, ...error.responseData };
  }
  throw new Error("Expected the mock to fail");
};

function signIn(permissionLevel, extra = {}) {
  sessionStorage.setItem("accessToken", "real-token");
  sessionStorage.setItem("authUser", JSON.stringify({ permissionLevel, fullname: "Ada Admin", ...extra }));
}

beforeEach(() => {
  sessionStorage.clear();
  resetMocks();
});

describe("profile mocks", () => {
  it("returns a profile and a names-only department that match the contract", async () => {
    const profile = (await call("GET", "/api/hub/me/profile")).data;
    expect(() => profileSchema.parse(profile)).not.toThrow();
    const department = (await call("GET", "/api/hub/me/department")).data;
    expect(() => myDepartmentSchema.parse(department)).not.toThrow();
    expect(Object.keys(department.members[0])).toEqual(["firstname", "lastname"]);
  });

  it("locks the profile for three months after a save", async () => {
    const body = { phonenumber: "0801 234 5678", address: "1 New Street" };
    const saved = (await call("PATCH", "/api/hub/me/profile", body)).data;
    expect(saved).toMatchObject(body);
    const days = (Date.parse(saved.lockedUntil) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(88);
    expect(days).toBeLessThan(93);
    expect(await failure(call("PATCH", "/api/hub/me/profile", body))).toMatchObject({
      status: 409,
      code: "PROFILE_LOCKED",
      lockedUntil: saved.lockedUntil,
    });
  });

  it("starts locked in the locked scenario", async () => {
    setScenario({ profile: "locked" });
    expect((await call("GET", "/api/hub/me/profile")).data.lockedUntil).not.toBeNull();
  });
});

describe("content mocks", () => {
  it("lists sermons and announcements that match the contract", async () => {
    const { sermons } = (await call("GET", "/api/hub/sermons")).data;
    const { announcements } = (await call("GET", "/api/hub/announcements")).data;
    expect(sermons.length).toBeGreaterThan(0);
    sermons.forEach((sermon) => expect(() => sermonSchema.parse(sermon)).not.toThrow());
    announcements.forEach((item) => expect(() => announcementSchema.parse(item)).not.toThrow());
  });

  it("lets only a Super Admin add and delete", async () => {
    const body = { title: "Notice", body: "Hello" };
    signIn("HOD");
    expect(await failure(call("POST", "/api/hub/announcements", body))).toMatchObject({
      status: 403,
      code: "CONTENT_NOT_ALLOWED",
    });
    signIn("SUPER_ADMIN");
    const { announcement } = (await call("POST", "/api/hub/announcements", body)).data;
    expect((await call("GET", "/api/hub/announcements")).data.announcements[0]).toEqual(announcement);
    await call("DELETE", `/api/hub/announcements/${announcement.id}`);
    const after = (await call("GET", "/api/hub/announcements")).data.announcements;
    expect(after.some((item) => item.id === announcement.id)).toBe(false);
    expect(await failure(call("DELETE", `/api/hub/announcements/${announcement.id}`))).toMatchObject({
      status: 404,
      code: "CONTENT_NOT_FOUND",
    });
  });
});

describe("attendance settings mocks", () => {
  const next = {
    geofence: { latitude: 6.6, longitude: 3.4, radiusMeters: 300, maxAccuracyMeters: 60 },
    schedule: { opensAt: "08:30", closesAt: "13:00" },
  };

  it("is Super Admin only", async () => {
    signIn("CHURCH_ADMIN");
    expect(await failure(call("GET", "/api/hub/attendance/settings"))).toMatchObject({
      status: 403,
      code: "SETTINGS_NOT_ALLOWED",
    });
  });

  it("saves settings that then drive the session hours and the geofence", async () => {
    signIn("SUPER_ADMIN");
    const before = (await call("GET", "/api/hub/attendance/settings")).data;
    expect(() => attendanceSettingsSchema.parse(before)).not.toThrow();
    await call("PUT", "/api/hub/attendance/settings", next);
    expect((await call("GET", "/api/hub/attendance/settings")).data).toEqual(next);
    const { session } = (await call("GET", "/api/hub/me/attendance/session")).data;
    expect(session.opensAt).toContain("T08:30:00");
    expect(session.closesAt).toContain("T13:00:00");
    const reading = await mockLocation({ latency: 0 });
    expect(reading.latitude).toBeCloseTo(6.6, 2);
  });

  it("opens and closes the session by hand, then goes back to the schedule", async () => {
    signIn("SUPER_ADMIN");
    const closed = (await call("POST", "/api/hub/attendance/session/override", { state: "closed" })).data;
    expect(() => sessionControlSchema.parse(closed)).not.toThrow();
    expect(closed).toMatchObject({ override: "closed", session: { state: "closed" } });
    expect((await call("GET", "/api/hub/me/attendance/session")).data.session.state).toBe("closed");
    const back = (await call("POST", "/api/hub/attendance/session/override", { state: null })).data;
    expect(back).toMatchObject({ override: null, session: { state: "open" } });
  });
});

describe("attendance record mocks", () => {
  const lookup = async (workerIds) =>
    (await call("POST", "/api/hub/attendance/records/lookup", { date: "2026-12-06", workerIds })).data.records;
  const correction = { workerId: "7", date: "2026-12-06", status: "Online", reason: null, note: "Joined online" };

  it("returns one contract-shaped record per worker, with a location only when self-marked", async () => {
    const records = await lookup(Array.from({ length: 30 }, (_, i) => String(i + 1)));
    expect(records).toHaveLength(30);
    for (const record of records) {
      expect(() => recordDetailSchema.parse(record)).not.toThrow();
      expect(record.location === null).toBe(record.source !== "self");
    }
    expect(new Set(records.map((record) => record.source)).size).toBe(3);
  });

  it("remembers a correction with who made it", async () => {
    signIn("HOD");
    const { record } = (await call("POST", "/api/hub/attendance/corrections", correction)).data;
    expect(record.correction).toMatchObject({ by: "Ada Admin", note: "Joined online", to: "Online" });
    expect((await lookup(["7"]))[0].correction).toEqual(record.correction);
  });

  it("requires a note, and a reason for Absent", async () => {
    signIn("HOD");
    expect(await failure(call("POST", "/api/hub/attendance/corrections", { ...correction, note: " " }))).toMatchObject({
      status: 422,
      code: "NOTE_REQUIRED",
    });
    expect(
      await failure(call("POST", "/api/hub/attendance/corrections", { ...correction, status: "Absent" }))
    ).toMatchObject({ status: 422, code: "REASON_REQUIRED" });
  });

  it("lets only a Super Admin correct after close", async () => {
    setScenario({ correction: "closed" });
    signIn("HOD");
    expect(await failure(call("POST", "/api/hub/attendance/corrections", correction))).toMatchObject({
      status: 409,
      code: "SESSION_CLOSED",
    });
    signIn("SUPER_ADMIN");
    expect((await call("POST", "/api/hub/attendance/corrections", correction)).data.record.correction.to).toBe("Online");
  });
});

describe("worker role mocks", () => {
  const hod = { permissionLevel: "HOD", scope: "Media" };
  const put = (roles) => call("PUT", "/api/hub/workers/42/roles", { roles });

  it("saves and returns roles that match the contract", async () => {
    signIn("SUPER_ADMIN");
    expect((await call("GET", "/api/hub/workers/42/roles")).data).toEqual({ workerId: "42", roles: [] });
    await put([hod]);
    const data = (await call("GET", "/api/hub/workers/42/roles")).data;
    expect(() => workerRolesSchema.parse(data)).not.toThrow();
    expect(data.roles).toEqual([hod]);
  });

  it("refuses a third role, a worker without an account, and anyone but a Super Admin", async () => {
    signIn("SUPER_ADMIN");
    expect(
      await failure(put([hod, { permissionLevel: "CHURCH_ADMIN", scope: null }, { permissionLevel: "TEAM_ADMIN", scope: "Technical" }]))
    ).toMatchObject({ status: 422, code: "ROLE_LIMIT" });
    setScenario({ roles: "no_account" });
    expect(await failure(put([hod]))).toMatchObject({ status: 409, code: "NO_ACCOUNT" });
    signIn("HOD");
    expect(await failure(put([hod]))).toMatchObject({ status: 403, code: "ROLES_NOT_ALLOWED" });
  });
});
