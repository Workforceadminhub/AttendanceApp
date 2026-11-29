import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import WorkersBallInvite from "./WorkersBallInvite";
import {
  confirmWorkersBallInvite,
  fetchWorkersBallInvite,
} from "../services/workersBall";

vi.mock("../services/workersBall", () => ({
  fetchWorkersBallInvite: vi.fn(),
  confirmWorkersBallInvite: vi.fn(),
  decodeQrCodeDataUrl: vi.fn().mockResolvedValue(null),
}));

window.scrollTo = vi.fn();

const renderInvite = (
  initialEntry = "/workers-ball/invite?token=01M6XPZEF3340FP0E8M1AX9E2D"
) =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/workers-ball/invite" element={<WorkersBallInvite />} />
        <Route path="/workers-ball/invite/:token" element={<WorkersBallInvite />} />
        <Route path="/wb26/invite" element={<WorkersBallInvite />} />
        <Route path="/wb26/invite/:token" element={<WorkersBallInvite />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("WorkersBallInvite (/workers-ball/invite)", () => {
  it("shows the registration closed notice and does not fetch or confirm invites", () => {
    renderInvite("/workers-ball/invite?token=01M6XPZEF3340FP0E8M1AX9E2D");

    expect(
      screen.getByRole("heading", { name: /^Registration Closed$/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Workers Ball 2026 Registration is Closed/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Confirm Invitation/i })
    ).not.toBeInTheDocument();
    expect(fetchWorkersBallInvite).not.toHaveBeenCalled();
    expect(confirmWorkersBallInvite).not.toHaveBeenCalled();
  });

  it("shows the registration closed notice on path-token invite links too", () => {
    renderInvite("/wb26/invite/01M6XPZEF3340FP0E8M1AX9E2D");

    expect(
      screen.getByText(/Workers Ball 2026 Registration is Closed/i)
    ).toBeInTheDocument();
    expect(fetchWorkersBallInvite).not.toHaveBeenCalled();
    expect(confirmWorkersBallInvite).not.toHaveBeenCalled();
  });
});
