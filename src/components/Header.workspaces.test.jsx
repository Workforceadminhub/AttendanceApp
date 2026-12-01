import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "react-toastify";
import Header from "./Header";
import { fetchWorkspaces, switchWorkspace } from "../services/workspaces";

vi.mock("../services/workspaces", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchWorkspaces: vi.fn(),
  switchWorkspace: vi.fn(),
}));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));

const HOD = { permissionLevel: "HOD", department: "Media", route: "/media", fullname: "Ada Obi" };
const WORKER = { permissionLevel: "WORKER", department: "Media", firstname: "Ada", lastname: "Obi", workerId: "w1" };
const BOTH = {
  activeId: "hod",
  workspaces: [
    { id: "hod", permissionLevel: "HOD", scope: "Media" },
    { id: "worker", permissionLevel: "WORKER", scope: "Media" },
  ],
};

function signIn(user, token = "token") {
  sessionStorage.setItem("accessToken", token);
  sessionStorage.setItem("authUser", JSON.stringify(user));
}

function renderHeader(entry = "/dashboard/media") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Header />
        <Routes>
          <Route path="/me" element={<div>Worker home</div>} />
          <Route path="*" element={<div>Other page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("Header workspaces", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it("shows the worker links for a worker", async () => {
    signIn(WORKER);
    fetchWorkspaces.mockResolvedValue({ activeId: "worker", workspaces: [BOTH.workspaces[1]] });
    renderHeader("/me");
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/me");
    expect(screen.getByRole("link", { name: "Attendance" })).toHaveAttribute("href", "/me/attendance");
    expect(screen.queryByRole("link", { name: "Workers" })).not.toBeInTheDocument();
    expect(screen.getByText("Worker")).toBeInTheDocument();
  });

  it("offers no switch to an account with one workspace", async () => {
    signIn(HOD);
    fetchWorkspaces.mockResolvedValue({ activeId: "hod", workspaces: [BOTH.workspaces[0]] });
    renderHeader();
    await waitFor(() => expect(fetchWorkspaces).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /switch workspace/i })).not.toBeInTheDocument();
  });

  it("offers no switch when the list cannot be loaded", async () => {
    signIn(HOD);
    fetchWorkspaces.mockRejectedValue(new Error("Network Error"));
    renderHeader();
    await waitFor(() => expect(fetchWorkspaces).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /switch workspace/i })).not.toBeInTheDocument();
  });

  it("switches to the worker workspace and lands on the worker home", async () => {
    signIn(HOD);
    fetchWorkspaces.mockResolvedValue(BOTH);
    switchWorkspace.mockResolvedValue({ accessToken: "worker-token", permissionLevel: "WORKER", user: WORKER });
    renderHeader();

    await userEvent.click(await screen.findByRole("button", { name: "HOD, switch workspace" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Worker, Media" }));

    expect(await screen.findByText("Worker home")).toBeInTheDocument();
    expect(switchWorkspace.mock.calls[0][0]).toBe("worker");
    expect(sessionStorage.getItem("accessToken")).toBe("worker-token");
    expect(JSON.parse(sessionStorage.getItem("authUser")).permissionLevel).toBe("WORKER");
  });

  it("stays put and says so when the switch fails", async () => {
    signIn(HOD);
    fetchWorkspaces.mockResolvedValue(BOTH);
    const error = new Error("Server error");
    error.status = 500;
    switchWorkspace.mockRejectedValue(error);
    renderHeader();

    await userEvent.click(await screen.findByRole("button", { name: "HOD, switch workspace" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Worker, Media" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Could not switch. Try again."));
    expect(sessionStorage.getItem("accessToken")).toBe("token");
    expect(screen.getByText("Other page")).toBeInTheDocument();
  });

  it("lists the switch in the mobile menu", async () => {
    signIn(HOD);
    fetchWorkspaces.mockResolvedValue(BOTH);
    renderHeader();
    await screen.findByRole("button", { name: "HOD, switch workspace" });
    await userEvent.click(screen.getByRole("button", { name: /open menu/i }));
    expect(screen.getByRole("button", { name: /^Worker, Media/ })).toBeInTheDocument();
  });
});
