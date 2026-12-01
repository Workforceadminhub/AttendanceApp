import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import Skeleton from "../ui/Skeleton";
import Tag from "../ui/Tag";
import { useConfirm } from "../ui/ConfirmDialog";
import { getErrorCode, isNetworkError } from "../../services/workerSelf";
import { workerFirstName, workerLastName } from "../../utils/workerSort";
import {
  ACCOUNT_ERROR,
  SKIP_REASON,
  inviteWorkers,
  lookupWorkerAccounts,
} from "../../services/workerAccounts";

const ACCOUNTS_KEY = "workerAccounts";

const STATUS_DISPLAY = {
  not_invited: { label: "Not invited", tone: "neutral" },
  invited: { label: "Invited", tone: "info" },
  expired: { label: "Invite expired", tone: "warning" },
  active: { label: "Active", tone: "success" },
  suspended: { label: "Suspended", tone: "danger" },
};

const SKIP_MESSAGE = {
  [SKIP_REASON.NO_EMAIL]: "has no email address",
  [SKIP_REASON.ALREADY_ACTIVE]: "already has an active account",
  [SKIP_REASON.SUSPENDED]: "is suspended",
  [SKIP_REASON.NOT_ALLOWED]: "is outside your department",
  [SKIP_REASON.NOT_FOUND]: "could not be found",
};

const INVITABLE = new Set(["not_invited", "invited", "expired"]);
/** Bulk invite leaves out workers whose invite is still valid. Resend covers them one at a time. */
const BULK_INVITABLE = new Set(["not_invited", "expired"]);

export const workerAccountId = (worker) => {
  const id = worker?.id ?? worker?.workerid;
  return id == null || id === "" ? null : String(id);
};

const hasEmail = (worker) => Boolean(String(worker?.email ?? "").trim());
const workerName = (worker) =>
  [workerFirstName(worker), workerLastName(worker)].filter(Boolean).join(" ").trim() || "this worker";
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function describeInviteError(error) {
  if (isNetworkError(error)) return "No connection. Check your internet and try again.";
  if (getErrorCode(error) === ACCOUNT_ERROR.INVITE_NOT_ALLOWED) {
    return "You do not have permission to send invites.";
  }
  return "Could not send the invite. Try again.";
}

function AccountCell({ worker, account, loading, sending, canInvite, onInvite }) {
  if (loading) return <Skeleton as="span" className="inline-block h-3 w-20" />;
  if (!account) return "-";
  const invitable = INVITABLE.has(account.status);
  if (invitable && !hasEmail(worker)) return <Tag>No email</Tag>;
  const { label, tone } = STATUS_DISPLAY[account.status];
  const action = account.status === "not_invited" ? "Invite" : "Resend";
  return (
    <span className="flex items-center gap-3">
      <Tag tone={tone}>{label}</Tag>
      {invitable && canInvite ? (
        <button
          type="button"
          onClick={() => onInvite(worker)}
          disabled={sending}
          aria-label={action === "Invite" ? `Invite ${workerName(worker)}` : `Resend invite to ${workerName(worker)}`}
          className="-my-2 py-2 text-sm font-medium text-ink-900 underline underline-offset-2 hover:text-ink-700 disabled:opacity-50"
        >
          {sending ? "Sending…" : action}
        </button>
      ) : null}
    </span>
  );
}

/**
 * Account status and invitations for the rows of a worker directory.
 *
 * Returns a ready `column` for WorkerDirectoryTable, plus `invitableCount(rows)`
 * and `inviteMany(rows)` for a bulk action on the current selection.
 * `canInvite(worker)` says whether this user may invite that worker.
 */
export function useWorkerAccounts(rows, { canInvite = () => true } = {}) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  const ids = useMemo(
    () => [...new Set((Array.isArray(rows) ? rows : []).map(workerAccountId).filter(Boolean))].sort(),
    [rows]
  );

  const lookup = useQuery({
    queryKey: [ACCOUNTS_KEY, ids],
    queryFn: () => lookupWorkerAccounts(ids),
    enabled: ids.length > 0,
    staleTime: 60 * 1000,
  });

  const accounts = useMemo(
    () => new Map((lookup.data ?? []).map((account) => [account.workerId, account])),
    [lookup.data]
  );

  const mutation = useMutation({
    mutationFn: inviteWorkers,
    onSuccess: (results) => {
      const updated = new Map(results.filter((r) => r.account).map((r) => [r.workerId, r.account]));
      if (updated.size === 0) return;
      queryClient.setQueriesData({ queryKey: [ACCOUNTS_KEY] }, (old) =>
        Array.isArray(old) ? old.map((account) => updated.get(account.workerId) ?? account) : old
      );
    },
  });

  const accountFor = (worker) => accounts.get(workerAccountId(worker)) ?? null;
  const isInvitable = (worker) => {
    const account = accountFor(worker);
    return Boolean(account) && INVITABLE.has(account.status) && hasEmail(worker) && canInvite(worker);
  };
  const isBulkInvitable = (worker) =>
    isInvitable(worker) && BULK_INVITABLE.has(accountFor(worker).status);
  const sendingIds = mutation.isPending ? new Set(mutation.variables) : null;

  const send = async (workers) => {
    try {
      return await mutation.mutateAsync(workers.map(workerAccountId));
    } catch (error) {
      toast.error(describeInviteError(error));
      return null;
    }
  };

  const inviteOne = async (worker) => {
    const wasInvited = accountFor(worker)?.status !== "not_invited";
    const results = await send([worker]);
    if (!results) return;
    const [result] = results;
    if (result?.outcome === "sent") {
      toast.success(`Invite ${wasInvited ? "resent" : "sent"} to ${workerName(worker)}`);
    } else {
      toast.info(`No invite sent: ${workerName(worker)} ${SKIP_MESSAGE[result?.reason] ?? "was skipped"}.`);
    }
  };

  const inviteMany = async (selected) => {
    const eligible = selected.filter(isBulkInvitable);
    if (eligible.length === 0) return;
    const left = selected.length - eligible.length;
    const ok = await confirm({
      title: "Send account invites",
      message:
        `${plural(eligible.length, "worker", "workers")} will be emailed a link to set up their account.` +
        (left > 0 ? ` ${plural(left, "selected worker is", "selected workers are")} left out.` : ""),
      confirmLabel: "Send invites",
    });
    if (!ok) return;
    const results = await send(eligible);
    if (!results) return;
    const sent = results.filter((r) => r.outcome === "sent").length;
    const skipped = results.length - sent;
    const summary =
      plural(sent, "invite", "invites") + " sent" + (skipped > 0 ? `, ${skipped} skipped` : "");
    if (sent > 0) toast.success(summary);
    else toast.info(summary);
  };

  const column = {
    key: "account",
    header: "Account",
    interactive: true,
    render: (worker) => (
      <AccountCell
        worker={worker}
        account={accountFor(worker)}
        loading={lookup.isPending && ids.length > 0}
        sending={Boolean(sendingIds?.has(workerAccountId(worker)))}
        canInvite={canInvite(worker)}
        onInvite={inviteOne}
      />
    ),
  };

  return {
    column,
    isSending: mutation.isPending,
    invitableCount: (selected) => selected.filter(isBulkInvitable).length,
    inviteMany,
  };
}
