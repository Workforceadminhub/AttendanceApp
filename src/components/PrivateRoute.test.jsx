import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PrivateRoute from "./PrivateRoute";

function renderAt(entry) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/me" element={<PrivateRoute><div>Worker home</div></PrivateRoute>} />
        <Route path="/me/attendance" element={<PrivateRoute><div>My attendance</div></PrivateRoute>} />
        <Route path="/workers/super-admin" element={<PrivateRoute><div>Directory</div></PrivateRoute>} />
        <Route path="/overview/super-admin" element={<div>Overview</div>} />
        <Route path="/login" element={<div>Login page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

function signIn(user) {
  sessionStorage.setItem("accessToken", "token");
  sessionStorage.setItem("authUser", JSON.stringify(user));
}

describe("PrivateRoute", () => {
  beforeEach(() => sessionStorage.clear());

  it("sends a signed-out visitor to login", () => {
    renderAt("/me");
    expect(screen.getByText("Login page")).toBeInTheDocument();
  });

  it("lets a worker into the worker pages", () => {
    signIn({ permissionLevel: "WORKER", department: "Media" });
    renderAt("/me/attendance");
    expect(screen.getByText("My attendance")).toBeInTheDocument();
  });

  it("sends a worker away from a management page to their home", () => {
    signIn({ permissionLevel: "WORKER", department: "Media" });
    renderAt("/workers/super-admin");
    expect(screen.getByText("Worker home")).toBeInTheDocument();
  });

  it("sends a leadership workspace away from the worker pages to its home", () => {
    signIn({ permissionLevel: "SUPER_ADMIN", department: "Super Admin" });
    renderAt("/me");
    expect(screen.getByText("Overview")).toBeInTheDocument();
  });

  it("lets a leadership workspace into a management page", () => {
    signIn({ permissionLevel: "SUPER_ADMIN", department: "Super Admin" });
    renderAt("/workers/super-admin");
    expect(screen.getByText("Directory")).toBeInTheDocument();
  });
});
