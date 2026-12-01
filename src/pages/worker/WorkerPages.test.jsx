import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ActivateAccount from "./ActivateAccount";
import WorkerAttendance from "./WorkerAttendance";
import {
  activateAccount,
  fetchActivationInvite,
  fetchCurrentSession,
  fetchMyAttendance,
  markMyAttendance,
} from "../../services/workerSelf";

vi.mock("../../services/workerSelf", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchActivationInvite: vi.fn(),
  activateAccount: vi.fn(),
  fetchCurrentSession: vi.fn(),
  fetchMyAttendance: vi.fn(),
  markMyAttendance: vi.fn(),
}));
vi.mock("../../services/attendance", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, fetchAttendanceOptions: vi.fn(async () => actual.DEFAULT_ATTENDANCE_OPTIONS) };
});

const STRONG = "Str0ng!Passw0rd";

function apiError(status, code, message = "Request failed") {
  const error = new Error(message);
  error.status = status;
  error.responseData = { code, message };
  return error;
}

function renderAt(entry, path, element) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path={path} element={element} />
          <Route path="/me" element={<div>Worker home</div>} />
          <Route path="/login" element={<div>Login page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const openSession = {
  id: "ses_2026-12-06",
  date: "2026-12-06",
  opensAt: "2026-12-06T07:00:00+01:00",
  closesAt: "2026-12-06T14:00:00+01:00",
  state: "open",
  myRecord: null,
};
const onlineRecord = {
  id: "att_1",
  sessionId: openSession.id,
  date: openSession.date,
  status: "Online",
  reason: null,
  source: "self",
  markedAt: "2026-12-06T09:12:00+01:00",
};

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  fetchMyAttendance.mockResolvedValue({
    year: 2026,
    summary: { marked: 0, present: 0, absent: 0, online: 0 },
    records: [],
  });
});

describe("ActivateAccount", () => {
  it("signs the worker in and opens their home after setting a password", async () => {
    fetchActivationInvite.mockResolvedValue({
      worker: { firstname: "Adaeze", lastname: "Okafor", email: "a***@example.com", department: "Media" },
      expiresAt: "2026-12-04T09:00:00Z",
    });
    activateAccount.mockResolvedValue({
      accessToken: "token-1",
      permissionLevel: "WORKER",
      user: { id: "u1", workerId: "w1", firstname: "Adaeze", lastname: "Okafor", email: "a@example.com", department: "Media" },
    });
    const user = userEvent.setup();
    renderAt("/activate/abc", "/activate/:token", <ActivateAccount />);

    expect(await screen.findByRole("heading", { name: "Welcome, Adaeze." })).toBeInTheDocument();
    const submit = screen.getByRole("button", { name: "Activate account" });
    expect(submit).toBeDisabled();

    await user.type(screen.getByLabelText("Create password"), STRONG);
    await user.type(screen.getByLabelText("Confirm password"), STRONG);
    await user.click(submit);

    expect(await screen.findByText("Worker home")).toBeInTheDocument();
    expect(activateAccount).toHaveBeenCalledWith("abc", { password: STRONG });
    expect(sessionStorage.getItem("accessToken")).toBe("token-1");
    expect(JSON.parse(sessionStorage.getItem("authUser")).permissionLevel).toBe("WORKER");
  });

  it.each([
    ["INVITE_EXPIRED", 410, "This invitation has expired."],
    ["INVITE_USED", 409, "This invitation has already been used."],
    ["INVITE_INVALID", 404, "This invitation link is not valid."],
    ["ACCOUNT_SUSPENDED", 403, "Your account is suspended."],
  ])("explains a %s link and shows no form", async (code, status, title) => {
    fetchActivationInvite.mockRejectedValue(apiError(status, code));
    renderAt("/activate/abc", "/activate/:token", <ActivateAccount />);

    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.queryByLabelText("Create password")).not.toBeInTheDocument();
  });
});

describe("WorkerAttendance", () => {
  it("will not submit Absent without a reason", async () => {
    fetchCurrentSession.mockResolvedValue(openSession);
    const user = userEvent.setup();
    renderAt("/me/attendance", "/me/attendance", <WorkerAttendance />);

    await user.click(await screen.findByRole("radio", { name: "Absent" }));
    await user.click(screen.getByRole("button", { name: "Submit attendance" }));

    expect(await screen.findByText("Select a reason.")).toBeInTheDocument();
    expect(markMyAttendance).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText("Reason"), "Work");
    markMyAttendance.mockResolvedValue({ ...onlineRecord, status: "Absent", reason: "Work" });
    await user.click(screen.getByRole("button", { name: "Submit attendance" }));

    await waitFor(() => expect(markMyAttendance).toHaveBeenCalledTimes(1));
    expect(markMyAttendance.mock.calls[0][0]).toMatchObject({
      sessionId: openSession.id,
      status: "Absent",
      reason: "Work",
    });
    expect(await screen.findByText("Attendance submitted.")).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Absent" })).not.toBeInTheDocument();
  });

  it("submits Online with no reason and locks the record", async () => {
    fetchCurrentSession.mockResolvedValue(openSession);
    markMyAttendance.mockResolvedValue(onlineRecord);
    const user = userEvent.setup();
    renderAt("/me/attendance", "/me/attendance", <WorkerAttendance />);

    await user.click(await screen.findByRole("radio", { name: "Online" }));
    expect(screen.queryByLabelText("Reason")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Submit attendance" }));

    expect(await screen.findByText("Attendance submitted.")).toBeInTheDocument();
    expect(markMyAttendance.mock.calls[0][0]).not.toHaveProperty("reason");
    expect(screen.queryByRole("button", { name: "Submit attendance" })).not.toBeInTheDocument();
  });

  it("shows no success and reuses the request id when the connection drops", async () => {
    fetchCurrentSession.mockResolvedValue(openSession);
    markMyAttendance.mockRejectedValueOnce(new Error("Network Error")).mockResolvedValueOnce(onlineRecord);
    const user = userEvent.setup();
    renderAt("/me/attendance", "/me/attendance", <WorkerAttendance />);

    await user.click(await screen.findByRole("radio", { name: "Online" }));
    await user.click(screen.getByRole("button", { name: "Submit attendance" }));

    expect(await screen.findByText("No connection. Your attendance was not saved.")).toBeInTheDocument();
    expect(screen.queryByText("Attendance submitted.")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Attendance submitted.")).toBeInTheDocument();
    const [first, second] = markMyAttendance.mock.calls.map(([body]) => body.clientRequestId);
    expect(first).toBeTruthy();
    expect(second).toBe(first);
  });

  it("shows the existing record when the worker was already marked", async () => {
    fetchCurrentSession.mockResolvedValue(openSession);
    const error = apiError(409, "ALREADY_MARKED");
    error.responseData.record = { ...onlineRecord, status: "Present", source: "hod" };
    markMyAttendance.mockRejectedValue(error);
    const user = userEvent.setup();
    renderAt("/me/attendance", "/me/attendance", <WorkerAttendance />);

    await user.click(await screen.findByRole("radio", { name: "Online" }));
    await user.click(screen.getByRole("button", { name: "Submit attendance" }));

    expect(await screen.findByText(/Your HOD/)).toBeInTheDocument();
    expect(screen.queryByText("Attendance submitted.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Submit|Try again/ })).not.toBeInTheDocument();
  });

  it.each([
    ["not_open", "Not open"],
    ["closed", "Closed"],
  ])("offers no form when the session is %s", async (state, label) => {
    fetchCurrentSession.mockResolvedValue({ ...openSession, state });
    renderAt("/me/attendance", "/me/attendance", <WorkerAttendance />);

    expect(await screen.findByText(label)).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("says so when there is no session", async () => {
    fetchCurrentSession.mockResolvedValue(null);
    renderAt("/me/attendance", "/me/attendance", <WorkerAttendance />);
    expect(await screen.findByText("No attendance session right now.")).toBeInTheDocument();
  });

  it("blocks a suspended worker", async () => {
    fetchCurrentSession.mockRejectedValue(apiError(403, "ACCOUNT_SUSPENDED"));
    renderAt("/me/attendance", "/me/attendance", <WorkerAttendance />);
    expect(await screen.findByRole("heading", { name: "Your account is suspended." })).toBeInTheDocument();
  });
});
