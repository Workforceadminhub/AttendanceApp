import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DepartmentAttendance from "./DepartmentAttendance";

const {
  getUserRoleMock,
  getDepartmentByUserMock,
  downloadAttendanceWorkbookMock,
  saveAsMock,
} = vi.hoisted(() => ({
  getUserRoleMock: vi.fn(),
  getDepartmentByUserMock: vi.fn(),
  downloadAttendanceWorkbookMock: vi.fn(),
  saveAsMock: vi.fn(),
}));

vi.mock("../Layout", () => ({ default: ({ children }) => children }));
vi.mock("../../utils/getUserRole", () => ({
  getUserRole: (...args) => getUserRoleMock(...args),
  filterTeamFromPermissions: (permissions) => permissions,
}));
vi.mock("../../utils/getUser", () => ({ getUser: () => ({ team: "Gbagada Campus" }) }));
vi.mock("../../utils/getDepartment", () => ({
  getDepartmentByUser: (...args) => getDepartmentByUserMock(...args),
}));
vi.mock("../../utils/expandPermissions", () => ({ expandPermissions: () => [] }));
vi.mock("../../utils/switchOffAttendance", () => ({
  switchOffAttendance: () => Promise.resolve(false),
}));
vi.mock("../../contexts/DepartmentsContext", () => ({ useAdminSelectOptions: () => [] }));
vi.mock("../../services/workers", () => ({
  fetchAdminWorkers: vi.fn().mockResolvedValue([]),
  fetchAdminWorkersPage: vi.fn().mockResolvedValue({
    data: [],
    pagination: { total: 0, totalPages: 1 },
  }),
  fetchWorkers: vi.fn().mockResolvedValue([]),
  removeWorker: vi.fn(),
}));
vi.mock("../../services/attendance", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchAttendanceSummary: vi
    .fn()
    .mockResolvedValue({ total: 0, present: 0, absent: 0, unmarked: 0 }),
}));
vi.mock("../../services/exportAttendance", () => ({
  downloadAttendanceWorkbook: (...args) => downloadAttendanceWorkbookMock(...args),
}));
vi.mock("file-saver", () => ({
  saveAs: (...args) => saveAsMock(...args),
}));

function renderAttendance(route) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <DepartmentAttendance />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("DepartmentAttendance workbook export access", () => {
  beforeEach(() => {
    getUserRoleMock.mockReset();
    getDepartmentByUserMock.mockReset();
    downloadAttendanceWorkbookMock.mockReset();
    saveAsMock.mockReset();
  });

  it("shows Export button for Church Admin on /attendance and downloads the workbook", async () => {
    getUserRoleMock.mockReturnValue({
      isSuperAdmin: false,
      isChurchAdmin: true,
      isTeamAdmin: false,
      isSubTeamAdmin: false,
      assignedDepartments: [],
    });
    getDepartmentByUserMock.mockReturnValue({
      team: "Gbagada Campus",
      department: "Church Admin",
    });
    const workbook = new Blob(["xlsx"], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    downloadAttendanceWorkbookMock.mockResolvedValue(workbook);

    renderAttendance("/attendance");

    const exportBtn = await screen.findByRole("button", { name: /^Export /i });
    expect(exportBtn).toBeInTheDocument();

    fireEvent.click(exportBtn);

    await waitFor(() => {
      expect(downloadAttendanceWorkbookMock).toHaveBeenCalledTimes(1);
      expect(saveAsMock).toHaveBeenCalledWith(
        workbook,
        expect.stringMatching(/^workers-attendance-\d{4}-\d{2}-\d{2}.*\.xlsx$/)
      );
    });
  });

  it("still shows Export button for Super Admin on /attendance/super-admin", async () => {
    getUserRoleMock.mockReturnValue({
      isSuperAdmin: true,
      isChurchAdmin: false,
      isTeamAdmin: false,
      isSubTeamAdmin: false,
      assignedDepartments: [],
    });
    getDepartmentByUserMock.mockReturnValue({
      team: "Super Admin",
      department: "Super Admin",
    });

    renderAttendance("/attendance/super-admin");

    expect(await screen.findByRole("button", { name: /^Export /i })).toBeInTheDocument();
  });

  it("hides campus-wide Export button for Church Admin on a team-specific page", () => {
    getUserRoleMock.mockReturnValue({
      isSuperAdmin: false,
      isChurchAdmin: true,
      isTeamAdmin: false,
      isSubTeamAdmin: false,
      assignedDepartments: [],
    });
    getDepartmentByUserMock.mockReturnValue({
      team: "Ministry",
      department: "Ministry",
    });

    renderAttendance("/attendance/admin/ministry");

    expect(screen.queryByRole("button", { name: /^Export /i })).not.toBeInTheDocument();
  });

  it("hides Export button for Team Admin", () => {
    getUserRoleMock.mockReturnValue({
      isSuperAdmin: false,
      isChurchAdmin: false,
      isTeamAdmin: true,
      isSubTeamAdmin: false,
      assignedDepartments: [],
    });
    getDepartmentByUserMock.mockReturnValue({
      team: "Ministry",
      department: "Ministry",
    });

    renderAttendance("/attendance/admin/ministry");

    expect(screen.queryByRole("button", { name: /^Export /i })).not.toBeInTheDocument();
  });
});
