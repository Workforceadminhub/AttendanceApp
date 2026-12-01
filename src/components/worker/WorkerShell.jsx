import { Suspense } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import LoadingState from "../LoadingState";
import { logoutSession } from "../../utils/authSession";

const tabClass = ({ isActive }) =>
  `inline-flex items-center min-h-touch border-b-2 text-sm font-medium transition-colors ${
    isActive
      ? "border-ink-900 text-ink-900"
      : "border-transparent text-ink-500 hover:text-ink-900"
  }`;

/**
 * Layout for a worker's own pages. Separate from the admin AppShell, whose
 * Header and RBAC bootstrap are built around managing a department.
 */
export default function WorkerShell() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const signOut = () => {
    logoutSession();
    queryClient.clear();
    navigate("/login", { replace: true });
  };

  return (
    <div className="min-h-screen bg-cream">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-white focus:px-3 focus:py-2 focus:text-sm"
      >
        Skip to content
      </a>
      <header className="border-b border-ink-200 bg-cream">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <img
            src="/logo.jpg"
            alt="Harvesters"
            width={120}
            height={48}
            className="h-12 w-auto select-none mix-blend-multiply"
          />
          <button type="button" onClick={signOut} className="qc-btn-ghost -mr-4">
            Sign out
          </button>
        </div>
        <nav aria-label="Worker" className="mx-auto flex max-w-3xl gap-6 px-4 sm:px-6 lg:px-8">
          <NavLink to="/me" end className={tabClass}>
            Home
          </NavLink>
          <NavLink to="/me/attendance" className={tabClass}>
            Attendance
          </NavLink>
        </nav>
      </header>
      <Suspense fallback={<LoadingState />}>
        <Outlet />
      </Suspense>
    </div>
  );
}
