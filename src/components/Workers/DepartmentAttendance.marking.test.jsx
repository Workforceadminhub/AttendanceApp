import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DepartmentAttendance from "./DepartmentAttendance";
import { fetchWorkers } from "../../services/workers";
import { addAttendance, fetchAttendanceOptions } from "../../services/attendance";

vi.mock("../Layout", () => ({ default: ({ children }) => children }));
vi.mock("../../hooks/useMediaQuery", () => ({ useMediaQuery: () => true }));
vi.mock("../../utils/getUserRole", () => ({
  getUserRole: () => ({
    isSuperAdmin: false,
    isChurchAdmin: false,
    isSubTeamAdmin: false,
    assignedDepartments: [],
  }),
  filterTeamFromPermissions: (permissions) => permissions,
}));
vi.mock("../../utils/getUser", () => ({
  getUser: () => ({ team: "Programs", permissions: ["Sound"] }),
}));
vi.mock("../../utils/getDepartment", () => ({
  getDepartmentByUser: () => ({ team: "Programs", department: "Sound" }),
}));
vi.mock("../../utils/expandPermissions", () => ({ expandPermissions: () => ["Sound"] }));
vi.mock("../../utils/switchOffAttendance", () => ({
  switchOffAttendance: () => Promise.resolve(false),
}));
vi.mock("../../contexts/DepartmentsContext", () => ({ useAdminSelectOptions: () => [] }));
vi.mock("../../services/workers", () => ({
  fetchAdminWorkers: vi.fn(),
  fetchAdminWorkersPage: vi.fn(),
  fetchWorkers: vi.fn(),
  removeWorker: vi.fn(),
}));
vi.mock("../../services/attendance", async (importOriginal) => ({
  ...(await importOriginal()),
  addAttendance: vi.fn(),
  fetchAttendanceOptions: vi.fn(),
  fetchAttendanceSummary: vi.fn(),
}));

const workers = [
  { id: 101, fullname: "Ada Obi", department: "Sound", team: "Programs", attendance: "" },
  { id: 102, fullname: "Bola Ade", department: "Sound", team: "Programs", attendance: "" },
  { id: 103, fullname: "Chi Eze", department: "Sound", team: "Programs", attendance: "" },
];

const selectOption = (combobox, optionText) => {
  fireEvent.mouseDown(combobox);
  fireEvent.keyDown(combobox, { key: "ArrowDown" });
  const option = screen.getByText(optionText, { selector: '[role="option"]' });
  fireEvent.click(option);
};

describe("DepartmentAttendance status and absent reason marking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchWorkers.mockResolvedValue(workers);
    fetchAttendanceOptions.mockResolvedValue({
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
    addAttendance.mockResolvedValue({ ok: true });
  });

  it("requires a reason when marking Absent and submits reason only for Absent entries", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/attendance/sound"]}>
          <DepartmentAttendance />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await screen.findByText("Ada Obi");
    await waitFor(() => expect(fetchAttendanceOptions).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Departments with unfilled attendance")).not.toBeInTheDocument();

    const statusSelects = screen.getAllByLabelText("Mark attendance");
    expect(statusSelects).toHaveLength(3);

    // 101 -> Present (no reason picker)
    selectOption(statusSelects[0], "Present");
    expect(screen.queryByLabelText("Reason for absent")).not.toBeInTheDocument();

    // 102 -> Absent (reason picker appears and Save button is disabled until a reason is picked)
    selectOption(statusSelects[1], "Absent");
    const reasonSelect = screen.getByLabelText("Reason for absent");
    expect(reasonSelect).toBeInTheDocument();
    const saveButton = screen.getByRole("button", { name: "Save attendance" });
    expect(saveButton).toBeDisabled();

    // 103 -> Online (still only 1 reason picker, Save remains disabled)
    selectOption(statusSelects[2], "Online");
    expect(screen.getAllByLabelText("Reason for absent")).toHaveLength(1);
    expect(saveButton).toBeDisabled();
    expect(addAttendance).not.toHaveBeenCalled();

    // Pick reason for 102 -> Save button becomes enabled and save succeeds with expected payload
    selectOption(reasonSelect, "Work");
    expect(saveButton).toBeEnabled();

    fireEvent.click(saveButton);
    await waitFor(() => expect(addAttendance).toHaveBeenCalledTimes(1));

    const payload = addAttendance.mock.calls[0][0];
    expect(payload).toHaveLength(3);
    expect(payload[0]).toMatchObject({ workerid: 101, department: "Sound", attendance: "Present" });
    expect(payload[0]).not.toHaveProperty("reason");
    expect(payload[1]).toMatchObject({
      workerid: 102,
      department: "Sound",
      attendance: "Absent",
      reason: "Work",
    });
    expect(payload[2]).toMatchObject({ workerid: 103, department: "Sound", attendance: "Online" });
    expect(payload[2]).not.toHaveProperty("reason");
  });
});
