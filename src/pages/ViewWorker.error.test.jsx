import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ViewWorker from "./ViewWorker";

const { apiRequestMock } = vi.hoisted(() => ({
  apiRequestMock: vi.fn(),
}));

vi.mock("../services/workerEditAccess", () => ({
  resolveWorkerForEditing: vi.fn(async (worker) => worker),
}));
vi.mock("../components/Layout", () => ({ default: ({ children }) => children }));
vi.mock("../utils/getUserRole", () => ({
  getUserRole: () => ({
    isHOD: true,
    isSuperAdmin: false,
    isChurchAdmin: false,
    user: { department: "Pearl ET", route: "/pearl" },
  }),
  canAccessDepartment: () => true,
}));
vi.mock("../services/departments", () => ({
  fetchTeamsAndDepartmentsForFilter: vi
    .fn()
    .mockResolvedValue({ teams: [], departmentsByTeam: {} }),
}));
vi.mock("../utils/apiClient", () => ({
  default: (...args) => apiRequestMock(...args),
}));
vi.mock("../services/hub/trainings", () => ({
  fetchWorkerTrainings: vi.fn().mockResolvedValue([]),
  fetchWorkerTrainingMetrics: vi.fn().mockResolvedValue({}),
}));

function renderViewWorker(path = "/worker/10535") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/worker/:workerId" element={<ViewWorker />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("ViewWorker error handling", () => {
  beforeEach(() => {
    apiRequestMock.mockReset();
  });

  afterEach(cleanup);

  it("shows 403 Access denied instead of 404 when the details endpoint forbids access", async () => {
    const err = new Error("You do not have permission to view this worker");
    err.status = 403;
    apiRequestMock.mockRejectedValueOnce(err);

    renderViewWorker();

    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    expect(screen.getByText("403")).toBeInTheDocument();
    expect(
      screen.getByText("You do not have permission to view this worker")
    ).toBeInTheDocument();
    expect(screen.queryByText("Worker not found")).not.toBeInTheDocument();
  });

  it("shows 404 Worker not found when the worker does not exist", async () => {
    const err = new Error("Not found");
    err.status = 404;
    apiRequestMock.mockRejectedValueOnce(err);

    renderViewWorker();

    expect(await screen.findByRole("heading", { name: "Worker not found" })).toBeInTheDocument();
    expect(screen.getByText("404")).toBeInTheDocument();
  });

  it("shows a retryable error state for 5xx/network errors and reloads on Try again", async () => {
    const err = new Error("Service unavailable");
    err.status = 503;
    apiRequestMock
      .mockRejectedValueOnce(err)
      .mockResolvedValueOnce({
        data: {
          id: 10535,
          firstname: "Abioye",
          lastname: "Adebisi",
          team: "Programs",
          department: "Pearl ET",
        },
      });

    renderViewWorker();

    expect(
      await screen.findByRole("heading", { name: "Unable to load worker" })
    ).toBeInTheDocument();
    expect(screen.getByText("503")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByLabelText(/First Name/)).toHaveValue("Abioye");
  });
});
