import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import WorkersBallRegistration from "./WorkersBallRegistration";

window.scrollTo = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("WorkersBallRegistration (/wb26)", () => {
  it("shows the registration closed notice immediately without a search input", () => {
    render(<WorkersBallRegistration />);

    expect(
      screen.getByRole("heading", { name: /^Registration Closed$/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Workers Ball 2026 Registration is Closed/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/New registrations and invitation confirmations are no longer being accepted/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Search Registry/i })
    ).not.toBeInTheDocument();
  });

  it("still allows replaying the opening animation from the header", () => {
    render(<WorkersBallRegistration />);

    fireEvent.click(screen.getByRole("button", { name: /Replay Intro/i }));
    expect(
      screen.getByRole("button", { name: /Skip Intro/i })
    ).toBeInTheDocument();
  });
});
