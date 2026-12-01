import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { ConfirmProvider } from "../ui/ConfirmDialog";
import WorkerDirectoryTable from "./WorkerDirectoryTable";
import { useWorkerAccounts } from "./useWorkerAccounts";
import { inviteWorkers, lookupWorkerAccounts } from "../../services/workerAccounts";

vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../../services/workerAccounts", async (importOriginal) => ({
  ...(await importOriginal()),
  lookupWorkerAccounts: vi.fn(),
  inviteWorkers: vi.fn(),
}));

const workers = [
  { id: 1, firstname: "Ada", lastname: "New", email: "ada@example.com" },
  { id: 2, firstname: "Bola", lastname: "Pending", email: "bola@example.com" },
  { id: 3, firstname: "Chi", lastname: "Late", email: "chi@example.com" },
  { id: 4, firstname: "Dee", lastname: "Done", email: "dee@example.com" },
  { id: 5, firstname: "Efe", lastname: "Held", email: "efe@example.com" },
  { id: 6, firstname: "Femi", lastname: "Nomail", email: "" },
];
const account = (workerId, status) => ({
  workerId: String(workerId),
  status,
  invitedAt: null,
  inviteExpiresAt: null,
  activatedAt: null,
});
const accounts = [
  account(1, "not_invited"),
  account(2, "invited"),
  account(3, "expired"),
  account(4, "active"),
  account(5, "suspended"),
  account(6, "not_invited"),
];

function Directory({ canInvite }) {
  const [selected] = useState(workers);
  const state = useWorkerAccounts(workers, canInvite ? { canInvite } : undefined);
  const count = state.invitableCount(selected);
  return (
    <>
      {count > 0 && (
        <button type="button" onClick={() => state.inviteMany(selected)}>
          Send account invites ({count})
        </button>
      )}
      <WorkerDirectoryTable
        columns={[{ key: "name", header: "Name", render: (w) => w.firstname }, state.column]}
        rows={workers}
      />
    </>
  );
}

function open(props) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ConfirmProvider>
          <Directory {...props} />
        </ConfirmProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const rowOf = async (name) => (await screen.findByText(name)).closest("tr");

describe("directory account column", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    lookupWorkerAccounts.mockResolvedValue(accounts);
  });

  it("shows each account status with the right action", async () => {
    open();
    expect(await screen.findByText("Not invited")).toBeInTheDocument();
    expect(lookupWorkerAccounts).toHaveBeenCalledWith(["1", "2", "3", "4", "5", "6"]);

    expect(within(await rowOf("Ada")).getByRole("button", { name: "Invite Ada New" })).toBeInTheDocument();
    expect(within(await rowOf("Bola")).getByText("Invited")).toBeInTheDocument();
    expect(within(await rowOf("Bola")).getByRole("button", { name: /^Resend/ })).toBeInTheDocument();
    expect(within(await rowOf("Chi")).getByText("Invite expired")).toBeInTheDocument();
    expect(within(await rowOf("Chi")).getByRole("button", { name: /^Resend/ })).toBeInTheDocument();
    expect(within(await rowOf("Dee")).getByText("Active")).toBeInTheDocument();
    expect(within(await rowOf("Dee")).queryByRole("button")).not.toBeInTheDocument();
    expect(within(await rowOf("Efe")).getByText("Suspended")).toBeInTheDocument();
    expect(within(await rowOf("Efe")).queryByRole("button")).not.toBeInTheDocument();
  });

  it("offers no invite to a worker without an email", async () => {
    open();
    const row = await rowOf("Femi");
    expect(await within(row).findByText("No email")).toBeInTheDocument();
    expect(within(row).queryByRole("button")).not.toBeInTheDocument();
  });

  it("hides the actions from a user who may not invite", async () => {
    open({ canInvite: () => false });
    expect(await screen.findByText("Not invited")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows a hyphen when status cannot be loaded", async () => {
    lookupWorkerAccounts.mockRejectedValue(Object.assign(new Error("boom"), { status: 500 }));
    open();
    await waitFor(() => expect(within(screen.getAllByRole("row")[1]).getByText("-")).toBeInTheDocument());
  });

  it("invites one worker and updates the row", async () => {
    inviteWorkers.mockResolvedValue([
      { workerId: "1", outcome: "sent", reason: null, account: account(1, "invited") },
    ]);
    open();
    fireEvent.click(await within(await rowOf("Ada")).findByRole("button", { name: /^Invite/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Invite sent to Ada New"));
    expect(inviteWorkers.mock.calls[0][0]).toEqual(["1"]);
    expect(within(await rowOf("Ada")).getByText("Invited")).toBeInTheDocument();
    expect(within(await rowOf("Ada")).getByRole("button", { name: /^Resend/ })).toBeInTheDocument();
  });

  it("says resent when the worker was already invited", async () => {
    inviteWorkers.mockResolvedValue([
      { workerId: "3", outcome: "sent", reason: null, account: account(3, "invited") },
    ]);
    open();
    fireEvent.click(await within(await rowOf("Chi")).findByRole("button", { name: /^Resend/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Invite resent to Chi Late"));
  });

  it("explains a skipped invite", async () => {
    inviteWorkers.mockResolvedValue([
      { workerId: "1", outcome: "skipped", reason: "NO_EMAIL", account: account(1, "not_invited") },
    ]);
    open();
    fireEvent.click(await within(await rowOf("Ada")).findByRole("button", { name: /^Invite/ }));
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith("No invite sent: Ada New has no email address.")
    );
  });

  it.each([
    [new Error("Network Error"), "No connection. Check your internet and try again."],
    [
      Object.assign(new Error("no"), { status: 403, responseData: { code: "INVITE_NOT_ALLOWED" } }),
      "You do not have permission to send invites.",
    ],
    [Object.assign(new Error("boom"), { status: 500 }), "Could not send the invite. Try again."],
  ])("reports a failed invite", async (error, message) => {
    inviteWorkers.mockRejectedValue(error);
    open();
    fireEvent.click(await within(await rowOf("Ada")).findByRole("button", { name: /^Invite/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(within(await rowOf("Ada")).getByText("Not invited")).toBeInTheDocument();
  });

  it("bulk invites only the workers who can be invited, after a confirmation", async () => {
    inviteWorkers.mockResolvedValue([
      { workerId: "1", outcome: "sent", reason: null, account: account(1, "invited") },
      { workerId: "2", outcome: "sent", reason: null, account: account(2, "invited") },
      { workerId: "3", outcome: "skipped", reason: "NO_EMAIL", account: account(3, "expired") },
    ]);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Send account invites (3)" }));
    expect(
      await screen.findByText(
        "3 workers will be emailed a link to set up their account. 3 selected workers are left out."
      )
    ).toBeInTheDocument();
    expect(inviteWorkers).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Send invites" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("2 invites sent, 1 skipped"));
    expect(inviteWorkers.mock.calls[0][0]).toEqual(["1", "2", "3"]);
  });

  it("sends nothing when the confirmation is cancelled", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Send account invites (3)" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText(/will be emailed/)).not.toBeInTheDocument());
    expect(inviteWorkers).not.toHaveBeenCalled();
  });
});
