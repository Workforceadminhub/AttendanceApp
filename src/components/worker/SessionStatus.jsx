import { Tag } from "../ui";
import { SOURCE_LABEL, STATUS_TONE, formatSessionDate, formatTime } from "./attendanceDisplay";

const STATE_TAG = {
  open: { tone: "live", label: "Open", live: true },
  not_open: { tone: "neutral", label: "Not open" },
  closed: { tone: "neutral", label: "Closed" },
};

/** Opening and closing time, phrased for the state the session is in. */
function windowLine(session) {
  if (session.state === "not_open") return `Opens ${formatTime(session.opensAt)}`;
  if (session.state === "open") return `Closes ${formatTime(session.closesAt)}`;
  return `Closed ${formatTime(session.closesAt)}`;
}

/**
 * The session's date, whether it is open, and the worker's own record if
 * they have one. Read-only: a submitted record cannot be edited here.
 */
export default function SessionStatus({ session, headingLevel: Heading = "h2" }) {
  const record = session.myRecord;
  const state = STATE_TAG[session.state];
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <Heading className="text-lg font-medium text-ink-900">
          {formatSessionDate(session.date)}
        </Heading>
        {record ? (
          <Tag tone={STATUS_TONE[record.status]}>{record.status}</Tag>
        ) : (
          <Tag tone={state.tone} live={state.live}>
            {state.label}
          </Tag>
        )}
      </div>
      {record ? (
        <dl className="mt-2 space-y-1 text-sm">
          {record.reason && (
            <div className="flex gap-2">
              <dt className="w-20 shrink-0 text-ink-500">Reason</dt>
              <dd className="text-ink-900">{record.reason}</dd>
            </div>
          )}
          <div className="flex gap-2">
            <dt className="w-20 shrink-0 text-ink-500">Marked</dt>
            <dd className="text-ink-900">
              {formatTime(record.markedAt)}, {SOURCE_LABEL[record.source]}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="qc-num mt-1 text-sm text-ink-500">{windowLine(session)}</p>
      )}
    </div>
  );
}
