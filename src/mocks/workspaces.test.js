import { beforeEach, describe, expect, it } from "vitest";
import { findMock } from "./index";
import { setScenario } from "./scenarios";
import { MOCK_TOKEN } from "./workerSelfService";
import { workspaceListSchema, workspaceSwitchSchema } from "../services/workspaces";

const call = (method, path, data) => findMock(method, path, { latency: 0 })({ data });
const list = async () => (await call("GET", "/api/hub/session/workspaces")).data;
const switchTo = (workspaceId) => call("POST", "/api/hub/session/workspace", { workspaceId });

function signInHod() {
  sessionStorage.setItem("accessToken", "real-token");
  sessionStorage.setItem(
    "authUser",
    JSON.stringify({ permissionLevel: "HOD", department: "Media", route: "/media" })
  );
}

describe("workspace mocks", () => {
  beforeEach(() => sessionStorage.clear());

  it("lists the leadership role and the worker workspace, matching the contract", async () => {
    signInHod();
    const data = await list();
    expect(() => workspaceListSchema.parse(data)).not.toThrow();
    expect(data.activeId).toBe("ws_leadership");
    expect(data.workspaces).toEqual([
      { id: "ws_leadership", permissionLevel: "HOD", scope: "Media" },
      { id: "ws_worker", permissionLevel: "WORKER", scope: "Media" },
    ]);
  });

  it("gives campus-wide roles no scope", async () => {
    sessionStorage.setItem("accessToken", "real-token");
    sessionStorage.setItem("authUser", JSON.stringify({ permissionLevel: "SUPER_ADMIN", department: "Super Admin" }));
    expect((await list()).workspaces[0]).toEqual({ id: "ws_leadership", permissionLevel: "SUPER_ADMIN", scope: null });
  });

  it("lists one workspace in the single scenario", async () => {
    signInHod();
    setScenario({ workspaces: "single" });
    expect((await list()).workspaces).toHaveLength(1);
  });

  it("switches to the worker workspace and back to the same leadership session", async () => {
    signInHod();
    const toWorker = (await switchTo("ws_worker")).data;
    expect(() => workspaceSwitchSchema.parse(toWorker)).not.toThrow();
    expect(toWorker.permissionLevel).toBe("WORKER");

    sessionStorage.setItem("accessToken", toWorker.accessToken);
    sessionStorage.setItem("authUser", JSON.stringify(toWorker.user));
    expect(toWorker.accessToken).toBe(MOCK_TOKEN);
    expect((await list()).activeId).toBe("ws_worker");

    const back = (await switchTo("ws_leadership")).data;
    expect(back.accessToken).toBe("real-token");
    expect(back.permissionLevel).toBe("HOD");
    expect(back.user.department).toBe("Media");
  });

  it("rejects a workspace the account does not have", async () => {
    signInHod();
    await expect(switchTo("ws_other")).rejects.toMatchObject({
      status: 404,
      responseData: { code: "WORKSPACE_NOT_FOUND" },
    });
  });

  it("fails the switch in the switch_fails scenario", async () => {
    signInHod();
    setScenario({ workspaces: "switch_fails" });
    await expect(switchTo("ws_worker")).rejects.toMatchObject({ status: 500 });
  });

  it("answers the signed-in bootstrap only for the mock worker", () => {
    signInHod();
    expect(findMock("GET", "/api/hub/rbac/me")).toBeNull();
    expect(findMock("GET", "/api/departments")).toBeNull();
    sessionStorage.setItem("accessToken", MOCK_TOKEN);
    expect(findMock("GET", "/api/hub/rbac/me")).not.toBeNull();
    expect(findMock("GET", "/api/departments")).not.toBeNull();
  });
});
