import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ConfirmProvider } from "../../components/ui/ConfirmDialog";
import Announcements from "../../components/worker/Announcements";
import WorkerRolesCard from "../../components/Workers/WorkerRolesCard";
import { CorrectionDialog, RecordDetail } from "../../components/Workers/useAttendanceRecords";
import AttendanceSettings from "../AttendanceSettings";
import ContentSettings from "../ContentSettings";
import WorkerProfile from "./WorkerProfile";
import WorkerSermons from "./WorkerSermons";
import { correctAttendance } from "../../services/attendanceRecords";
import {
  fetchAttendanceSettings,
  fetchSessionControl,
  overrideSession,
  saveAttendanceSettings,
} from "../../services/attendanceSettings";
import { createAnnouncement, fetchAnnouncements, fetchSermons } from "../../services/workerContent";
import { fetchMyDepartment, fetchMyProfile, updateMyProfile } from "../../services/workerProfile";
import { fetchWorkerRoles, saveWorkerRoles } from "../../services/workerRoles";

vi.mock("../../services/workerProfile", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchMyProfile: vi.fn(),
  fetchMyDepartment: vi.fn(),
  updateMyProfile: vi.fn(),
}));
vi.mock("../../services/workerContent", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchSermons: vi.fn(),
  fetchAnnouncements: vi.fn(),
  createAnnouncement: vi.fn(),
}));
vi.mock("../../services/attendanceSettings", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchAttendanceSettings: vi.fn(),
  saveAttendanceSettings: vi.fn(),
  fetchSessionControl: vi.fn(),
  overrideSession: vi.fn(),
}));
vi.mock("../../services/attendanceRecords", async (importOriginal) => ({
  ...(await importOriginal()),
  correctAttendance: vi.fn(),
}));
vi.mock("../../services/workerRoles", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchWorkerRoles: vi.fn(),
  saveWorkerRoles: vi.fn(),
}));

function apiError(status, code, extra = {}) {
  const error = new Error("Request failed");
  error.status = status;
  error.responseData = { code, ...extra };
  return error;
}

function renderPage(element, entry = "/page") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <ConfirmProvider>
          <Routes>
            <Route path="/page" element={element} />
            <Route path="*" element={<div>Somewhere else</div>} />
          </Routes>
        </ConfirmProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function signIn(permissionLevel) {
  sessionStorage.setItem("accessToken", "token");
  sessionStorage.setItem("authUser", JSON.stringify({ permissionLevel, department: "Media" }));
}

const profile = {
  firstname: "Adaeze",
  lastname: "Okafor",
  email: "adaeze@example.com",
  department: "Media",
  team: null,
  birthdate: "14 March",
  phonenumber: "0803 555 0142",
  address: "12 Adeola Close",
  lockedUntil: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  fetchMyDepartment.mockResolvedValue({ department: "Media", members: [{ firstname: "Tunde", lastname: "Bakare" }] });
});

describe("WorkerProfile", () => {
  it("shows the profile, a hyphen for an empty value, and the department names", async () => {
    fetchMyProfile.mockResolvedValue(profile);
    renderPage(<WorkerProfile />);
    expect(await screen.findByText("Adaeze Okafor")).toBeInTheDocument();
    expect(screen.getByText("Team").nextElementSibling).toHaveTextContent("-");
    expect(await screen.findByText("Tunde Bakare")).toBeInTheDocument();
  });

  it("validates, confirms, then saves phone and address", async () => {
    const user = userEvent.setup();
    fetchMyProfile.mockResolvedValue(profile);
    updateMyProfile.mockResolvedValue({ ...profile, phonenumber: "0801 234 5678", lockedUntil: "2027-03-02T10:00:00Z" });
    renderPage(<WorkerProfile />);
    await user.click(await screen.findByRole("button", { name: "Edit phone and address" }));
    const phone = screen.getByLabelText("Phone number");
    await user.clear(phone);
    await user.type(phone, "abc");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Enter a valid phone number")).toBeInTheDocument();
    expect(updateMyProfile).not.toHaveBeenCalled();

    await user.clear(phone);
    await user.type(phone, "0801 234 5678");
    await user.click(screen.getByRole("button", { name: "Save" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(updateMyProfile.mock.calls[0][0]).toEqual({ phonenumber: "0801 234 5678", address: "12 Adeola Close" })
    );
    expect(await screen.findByText(/again on 2 March 2027/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit phone and address" })).not.toBeInTheDocument();
  });

  it("offers no edit while locked", async () => {
    fetchMyProfile.mockResolvedValue({ ...profile, lockedUntil: "2099-01-05T10:00:00Z" });
    renderPage(<WorkerProfile />);
    expect(await screen.findByText(/again on 5 January 2099/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit phone and address" })).not.toBeInTheDocument();
  });
});

describe("Sermons and announcements", () => {
  it("links each sermon to YouTube in a new tab", async () => {
    fetchSermons.mockResolvedValue([
      { id: "s1", title: "Built to last", youtubeUrl: "https://youtu.be/abcdef12345", preacher: null, date: "2026-11-29" },
    ]);
    renderPage(<WorkerSermons />);
    const link = await screen.findByRole("link", { name: /Watch Built to last/ });
    expect(link).toHaveAttribute("href", "https://youtu.be/abcdef12345");
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.getByText("29 Nov 2026")).toBeInTheDocument();
  });

  it("says so when there are no sermons", async () => {
    fetchSermons.mockResolvedValue([]);
    renderPage(<WorkerSermons />);
    expect(await screen.findByText("No sermons yet.")).toBeInTheDocument();
  });

  it("leaves the announcements section out when there are none", async () => {
    fetchAnnouncements.mockResolvedValue([]);
    renderPage(<Announcements />);
    await waitFor(() => expect(fetchAnnouncements).toHaveBeenCalled());
    expect(screen.queryByText("Announcements")).not.toBeInTheDocument();
  });

  it("lets a Super Admin add an announcement", async () => {
    const user = userEvent.setup();
    signIn("SUPER_ADMIN");
    fetchSermons.mockResolvedValue([]);
    fetchAnnouncements.mockResolvedValue([]);
    createAnnouncement.mockResolvedValue({ id: "a1", title: "Notice", body: "Hello", publishedAt: "2026-12-01T09:00:00Z" });
    renderPage(<ContentSettings />);
    await user.click(screen.getByRole("button", { name: "Add announcement" }));
    expect(screen.getByText("Enter a title")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Title", { selector: "#announcements-title" }), "Notice");
    await user.type(screen.getByLabelText("Message"), "Hello");
    await user.click(screen.getByRole("button", { name: "Add announcement" }));
    await waitFor(() => expect(createAnnouncement.mock.calls[0][0]).toEqual({ title: "Notice", body: "Hello" }));
  });

  it("turns away anyone who is not a Super Admin", async () => {
    signIn("HOD");
    fetchSermons.mockResolvedValue([]);
    fetchAnnouncements.mockResolvedValue([]);
    renderPage(<ContentSettings />);
    expect(await screen.findByText("Somewhere else")).toBeInTheDocument();
  });
});

describe("AttendanceSettings", () => {
  const settings = {
    geofence: { latitude: 6.5531, longitude: 3.3884, radiusMeters: 150, maxAccuracyMeters: 100 },
    schedule: { opensAt: "07:00", closesAt: "14:00" },
  };
  const session = {
    id: "ses_2026-12-06",
    date: "2026-12-06",
    opensAt: "2026-12-06T07:00:00+01:00",
    closesAt: "2026-12-06T14:00:00+01:00",
    state: "open",
  };

  beforeEach(() => {
    signIn("SUPER_ADMIN");
    fetchAttendanceSettings.mockResolvedValue(settings);
    fetchSessionControl.mockResolvedValue({ session, override: null });
  });

  it("rejects a radius out of range and saves a valid change", async () => {
    const user = userEvent.setup();
    saveAttendanceSettings.mockImplementation(async (body) => body);
    renderPage(<AttendanceSettings />);
    const radius = await screen.findByLabelText("Radius (m)");
    await user.clear(radius);
    await user.type(radius, "5");
    await user.click(screen.getByRole("button", { name: "Save settings" }));
    expect(screen.getByText("At least 20 m")).toBeInTheDocument();
    expect(saveAttendanceSettings).not.toHaveBeenCalled();
    await user.clear(radius);
    await user.type(radius, "250");
    await user.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() =>
      expect(saveAttendanceSettings.mock.calls[0][0]).toEqual({
        ...settings,
        geofence: { ...settings.geofence, radiusMeters: 250 },
      })
    );
  });

  it("closes the open session after a confirmation", async () => {
    const user = userEvent.setup();
    overrideSession.mockResolvedValue({ session: { ...session, state: "closed" }, override: "closed" });
    renderPage(<AttendanceSettings />);
    await user.click(await screen.findByRole("button", { name: "Close now" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(overrideSession.mock.calls[0][0]).toBe("closed"));
    expect(await screen.findByText("Closed by hand")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to schedule" })).toBeInTheDocument();
  });
});

describe("Attendance records", () => {
  const options = (labels) => labels.map((label) => ({ value: label, label }));
  const person = { id: 7, fullname: "Tunde Bakare", attendance: "Present" };

  it("shows source, location, the review flag and a correction", () => {
    render(
      <RecordDetail
        record={{
          workerId: "7",
          source: "self",
          markedAt: "2026-12-06T09:12:00+01:00",
          location: { result: "pass", distanceMeters: 42 },
          flaggedForReview: true,
          correction: { by: "Ada Admin", at: "2026-12-06T11:00:00+01:00", note: "Left early", from: "Present", to: "Absent" },
        }}
      />
    );
    expect(screen.getByText("Self")).toBeInTheDocument();
    expect(screen.getByText(/At church, 40/)).toBeInTheDocument();
    expect(screen.getByText("Review location")).toBeInTheDocument();
    expect(screen.getByText("Corrected Present to Absent by Ada Admin")).toBeInTheDocument();
  });

  it("needs a status, a reason for Absent and a note before it sends a correction", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    correctAttendance.mockResolvedValue({});
    renderPage(
      <CorrectionDialog
        person={person}
        date="2026-12-06"
        statusOptions={options(["Present", "Absent", "Online"])}
        reasonOptions={options(["Travelled"])}
        onClose={onClose}
      />
    );
    const status = screen.getByLabelText("Change to");
    expect(within(status).queryByRole("option", { name: "Present" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save correction" }));
    expect(screen.getByText("Choose a status")).toBeInTheDocument();
    expect(screen.getByText("Say why you are correcting this")).toBeInTheDocument();

    await user.selectOptions(status, "Absent");
    await user.type(screen.getByLabelText("Note"), "Left before service");
    await user.click(screen.getByRole("button", { name: "Save correction" }));
    expect(screen.getByText("Select a reason")).toBeInTheDocument();
    expect(correctAttendance).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText("Reason"), "Travelled");
    await user.click(screen.getByRole("button", { name: "Save correction" }));
    await waitFor(() =>
      expect(correctAttendance.mock.calls[0][0]).toEqual({
        workerId: "7",
        date: "2026-12-06",
        status: "Absent",
        reason: "Travelled",
        note: "Left before service",
      })
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("explains a correction refused after close", async () => {
    const user = userEvent.setup();
    correctAttendance.mockRejectedValue(apiError(409, "SESSION_CLOSED"));
    renderPage(
      <CorrectionDialog person={person} date="2026-12-06" statusOptions={options(["Present", "Online"])} reasonOptions={[]} onClose={vi.fn()} />
    );
    await user.selectOptions(screen.getByLabelText("Change to"), "Online");
    await user.type(screen.getByLabelText("Note"), "Joined online");
    await user.click(screen.getByRole("button", { name: "Save correction" }));
    expect(await screen.findByText(/Only a Super Admin can correct it now/)).toBeInTheDocument();
  });
});

describe("WorkerRolesCard", () => {
  const card = (
    <WorkerRolesCard workerId={42} departmentOptions={["All", "Media", "Ushering"]} teamOptions={[{ value: "Technical", label: "Technical" }]} />
  );

  it("adds a role with the scope it needs", async () => {
    const user = userEvent.setup();
    fetchWorkerRoles.mockResolvedValue({ workerId: "42", roles: [] });
    saveWorkerRoles.mockImplementation(async (workerId, roles) => ({ workerId, roles }));
    renderPage(card);
    expect(await screen.findByText("Worker only.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add role" })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Role"), "HOD");
    const scope = screen.getByLabelText("Department");
    expect(within(scope).queryByRole("option", { name: "All" })).not.toBeInTheDocument();
    await user.selectOptions(scope, "Media");
    await user.click(screen.getByRole("button", { name: "Add role" }));
    await waitFor(() =>
      expect(saveWorkerRoles).toHaveBeenCalledWith("42", [{ permissionLevel: "HOD", scope: "Media" }])
    );
    expect(await screen.findByText("HOD, Media")).toBeInTheDocument();
  });

  it("offers no third role", async () => {
    fetchWorkerRoles.mockResolvedValue({
      workerId: "42",
      roles: [
        { permissionLevel: "HOD", scope: "Media" },
        { permissionLevel: "CHURCH_ADMIN", scope: null },
      ],
    });
    renderPage(card);
    expect(await screen.findByText("Church Admin")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add role" })).not.toBeInTheDocument();
  });

  it("renders nothing when roles are not available", async () => {
    fetchWorkerRoles.mockRejectedValue(apiError(404));
    renderPage(card);
    await waitFor(() => expect(fetchWorkerRoles).toHaveBeenCalled());
    expect(screen.queryByText("Leadership roles")).not.toBeInTheDocument();
  });
});
