import { beforeEach, describe, expect, it, vi } from "vitest";
import apiRequest from "../utils/apiClient";
import {
  DEFAULT_ABSENT_REASONS,
  DEFAULT_ATTENDANCE_STATUSES,
  addAttendance,
  fetchAttendanceOptions,
  normalizeAttendanceOptions,
} from "./attendance";

vi.mock("../utils/apiClient", () => ({ default: vi.fn() }));

describe("fetchAttendanceOptions", () => {
  beforeEach(() => vi.resetAllMocks());

  it("fetches statuses and absent reasons from GET /api/hub/attendance/options", async () => {
    apiRequest.mockResolvedValue({
      success: true,
      data: {
        statuses: ["Present", "Absent", "Online"],
        reasons: ["Work", "School/Exams", "Health Reasons"],
      },
    });

    const result = await fetchAttendanceOptions();

    expect(apiRequest).toHaveBeenCalledWith(
      "GET",
      "/api/hub/attendance/options",
      undefined,
      undefined
    );
    expect(result).toEqual({
      statuses: [
        { value: "Present", label: "Present" },
        { value: "Absent", label: "Absent" },
        { value: "Online", label: "Online" },
      ],
      reasons: [
        { value: "Work", label: "Work" },
        { value: "School/Exams", label: "School/Exams" },
        { value: "Health Reasons", label: "Health Reasons" },
      ],
    });
  });

  it("normalizes object-shaped options and falls back to defaults when keys are missing", () => {
    const normalized = normalizeAttendanceOptions({
      status: [{ value: "Present", label: "Present" }],
      absent_reasons: [],
    });

    expect(normalized.statuses).toEqual([{ value: "Present", label: "Present" }]);
    expect(normalized.reasons.map((r) => r.label)).toEqual(DEFAULT_ABSENT_REASONS);
    expect(DEFAULT_ATTENDANCE_STATUSES).toEqual(["Present", "Absent", "Online"]);
    expect(DEFAULT_ABSENT_REASONS).toHaveLength(22);
  });

  it("rejects when the endpoint returns an error", async () => {
    apiRequest.mockResolvedValue({ error: "Service unavailable" });
    await expect(fetchAttendanceOptions()).rejects.toThrow("Service unavailable");
  });
});

describe("addAttendance", () => {
  beforeEach(() => vi.resetAllMocks());

  it("includes reason only when status is Absent", async () => {
    apiRequest.mockResolvedValue({ success: true, data: { saved: 3 } });

    await addAttendance([
      { workerid: 101, department: "Sound", attendance: "Present", reason: "Work" },
      { workerid: 102, department: "Sound", attendance: "Absent", reason: "Work" },
      { workerid: 103, department: "Sound", attendance: "Online" },
    ]);

    expect(apiRequest).toHaveBeenCalledTimes(1);
    const [method, endpoint, body] = apiRequest.mock.calls[0];
    expect(method).toBe("POST");
    expect(endpoint).toBe("/api/attendance/add");
    expect(body.attendance).toHaveLength(3);

    expect(body.attendance[0]).toMatchObject({
      workerid: 101,
      department: "Sound",
      attendance: "Present",
    });
    expect(body.attendance[0]).not.toHaveProperty("reason");

    expect(body.attendance[1]).toMatchObject({
      workerid: 102,
      department: "Sound",
      attendance: "Absent",
      reason: "Work",
    });

    expect(body.attendance[2]).toMatchObject({
      workerid: 103,
      department: "Sound",
      attendance: "Online",
    });
    expect(body.attendance[2]).not.toHaveProperty("reason");
  });
});
