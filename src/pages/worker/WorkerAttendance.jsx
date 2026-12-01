import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Layout from "../../components/Layout";
import LoadingState from "../../components/LoadingState";
import { Tag } from "../../components/ui";
import SuccessMark from "../../components/ui/SuccessMark";
import SessionStatus from "../../components/worker/SessionStatus";
import SuspendedNotice from "../../components/worker/SuspendedNotice";
import {
  SOURCE_LABEL,
  STATUS_TONE,
  formatDistance,
  formatShortDate,
} from "../../components/worker/attendanceDisplay";
import { useAttendanceOptions } from "../../hooks/useAttendanceQueries";
import {
  useCurrentSession,
  useMarkMyAttendance,
  useMyAttendance,
} from "../../hooks/useWorkerSelfQueries";
import { queryKeys } from "../../queries/queryKeys";
import { DEFAULT_ATTENDANCE_OPTIONS } from "../../services/attendance";
import {
  WORKER_ERROR,
  getErrorCode,
  isNetworkError,
  newClientRequestId,
} from "../../services/workerSelf";
import {
  LOCATION_ERROR,
  getCurrentLocation,
  getLocationErrorCode,
} from "../../utils/geolocation";

const SELF_SERVICE_STATUSES = ["Present", "Absent", "Online"];

const DEVICE_LOCATION_MESSAGE = {
  [LOCATION_ERROR.PERMISSION_DENIED]:
    "Location access is blocked. Allow location for this site in your browser settings, then try again.",
  [LOCATION_ERROR.POSITION_UNAVAILABLE]:
    "We could not get your location. Turn on location services and try again.",
  [LOCATION_ERROR.TIMEOUT]:
    "Finding your location took too long. Move outdoors or near a window and try again.",
  [LOCATION_ERROR.UNSUPPORTED]:
    "This browser cannot share your location. Open the Hub in Chrome or Safari.",
};

function describeSubmitError(error) {
  if (isNetworkError(error)) return "No connection. Your attendance was not saved.";
  const code = getErrorCode(error);
  if (code === WORKER_ERROR.OUTSIDE_GEOFENCE) {
    const distance = error.responseData?.distanceMeters;
    return Number.isFinite(distance)
      ? `You are about ${formatDistance(distance)} from church. Present can only be marked at church.`
      : "You are not at church. Present can only be marked at church.";
  }
  if (code === WORKER_ERROR.LOCATION_ACCURACY_LOW) {
    return "Your location is not precise enough yet. Turn on Wi-Fi, move outdoors and try again.";
  }
  return error.message;
}

function MarkAttendanceForm({ session, onMarked }) {
  const queryClient = useQueryClient();
  const { data: options = DEFAULT_ATTENDANCE_OPTIONS } = useAttendanceOptions();
  const mark = useMarkMyAttendance();
  const [status, setStatus] = useState("");
  const [reason, setReason] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const busy = locating || mark.isPending;
  const reasonRef = useRef(null);
  // One id per distinct submission; a retry of the same choice reuses it.
  const requestRef = useRef({ key: "", id: "" });

  const submit = async () => {
    if (!status) {
      setFieldError("status");
      return;
    }
    if (status === "Absent" && !reason) {
      setFieldError("reason");
      reasonRef.current?.focus();
      return;
    }
    setFieldError("");
    setLocationError("");

    let location;
    if (status === "Present") {
      setLocating(true);
      try {
        location = await getCurrentLocation();
      } catch (error) {
        setLocationError(
          DEVICE_LOCATION_MESSAGE[getLocationErrorCode(error)] ??
            DEVICE_LOCATION_MESSAGE[LOCATION_ERROR.POSITION_UNAVAILABLE]
        );
        return;
      } finally {
        setLocating(false);
      }
    }

    const key = `${session.id}|${status}|${reason}`;
    if (requestRef.current.key !== key) {
      requestRef.current = { key, id: newClientRequestId() };
    }
    const body = { sessionId: session.id, status, clientRequestId: requestRef.current.id };
    if (status === "Absent") body.reason = reason;
    if (status === "Present") body.location = location;

    mark.mutate(body, {
      onSuccess: onMarked,
      onError: (error) => {
        const code = getErrorCode(error);
        if (code === WORKER_ERROR.ALREADY_MARKED && error.responseData?.record) {
          queryClient.setQueryData(queryKeys.myAttendanceSession(), (current) =>
            current ? { ...current, myRecord: error.responseData.record } : current
          );
          queryClient.invalidateQueries({ queryKey: queryKeys.myAttendance() });
        } else if (
          code === WORKER_ERROR.ALREADY_MARKED ||
          code === WORKER_ERROR.SESSION_CLOSED ||
          code === WORKER_ERROR.SESSION_NOT_OPEN
        ) {
          queryClient.invalidateQueries({ queryKey: queryKeys.myAttendanceSession() });
        }
      },
    });
  };

  const submitError = locationError || (mark.error ? describeSubmitError(mark.error) : "");

  return (
    <form
      noValidate
      className="mt-5 border-t border-ink-200 pt-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) submit();
      }}
    >
      <fieldset disabled={busy}>
        <legend className="qc-label">Your attendance</legend>
        <div className="space-y-2">
          {SELF_SERVICE_STATUSES.map((option) => (
            <label
              key={option}
              className="flex min-h-[52px] cursor-pointer items-center gap-3 rounded-md border border-ink-200 bg-white px-4 text-base text-ink-900 transition-colors hover:border-ink-400 has-[:checked]:border-ink-900 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink-900/20"
            >
              <input
                type="radio"
                name="status"
                value={option}
                checked={status === option}
                onChange={() => {
                  setStatus(option);
                  setFieldError("");
                  setLocationError("");
                  mark.reset();
                }}
                aria-describedby={fieldError === "status" ? "status-error" : undefined}
                className="h-4 w-4 accent-ink-900"
              />
              {option}
            </label>
          ))}
        </div>
        {fieldError === "status" && (
          <p id="status-error" role="alert" className="mt-2 text-sm text-brick">
            Choose Present, Absent or Online.
          </p>
        )}

        {status === "Absent" && (
          <div className="mt-4">
            <label htmlFor="absent-reason" className="qc-label">
              Reason
            </label>
            <select
              id="absent-reason"
              name="reason"
              ref={reasonRef}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                setFieldError("");
              }}
              aria-invalid={fieldError === "reason"}
              aria-describedby={fieldError === "reason" ? "reason-error" : undefined}
              className="qc-input"
            >
              <option value="">Select a reason</option>
              {options.reasons.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {fieldError === "reason" && (
              <p id="reason-error" role="alert" className="mt-2 text-sm text-brick">
                Select a reason.
              </p>
            )}
          </div>
        )}
      </fieldset>

      {submitError && (
        <p role="alert" className="mt-4 rounded-md border border-brick/40 bg-brick-50 px-4 py-3 text-sm text-ink-900">
          {submitError}
        </p>
      )}

      <button type="submit" disabled={busy} className="qc-btn-primary mt-5 w-full">
        {locating
          ? "Checking location…"
          : mark.isPending
            ? "Submitting…"
            : submitError
              ? "Try again"
              : "Submit attendance"}
      </button>
    </form>
  );
}

function AttendanceLog({ year }) {
  const { data, isLoading, error, refetch } = useMyAttendance(year);
  const records = data?.records ?? [];

  return (
    <section aria-labelledby="log-title" className="mt-8">
      <h2 id="log-title" className="qc-section-title">
        Marked Sundays, {year}
      </h2>
      {isLoading ? (
        <LoadingState type="card" className="mt-3 qc-card" />
      ) : error ? (
        <div role="alert" className="qc-card mt-3 flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-ink-900">We could not load your attendance.</p>
          <button type="button" onClick={() => refetch()} className="qc-btn-secondary">
            Try again
          </button>
        </div>
      ) : records.length === 0 ? (
        <p className="mt-3 text-sm text-ink-700">No Sundays marked yet.</p>
      ) : (
        <ul className="qc-card mt-3 divide-y divide-ink-200">
          {records.map((record) => (
            <li key={record.id} className="flex items-start gap-4 px-4 py-3">
              <span className="qc-num w-16 shrink-0 text-sm text-ink-900">
                {formatShortDate(record.date)}
              </span>
              <div className="min-w-0 flex-1">
                <Tag tone={STATUS_TONE[record.status]}>{record.status}</Tag>
                {record.reason && (
                  <p className="mt-1 break-words text-sm text-ink-700">{record.reason}</p>
                )}
              </div>
              <span className="shrink-0 text-xs text-ink-500">{SOURCE_LABEL[record.source]}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function WorkerAttendance() {
  const year = new Date().getFullYear();
  const { data: session, isLoading, error, refetch } = useCurrentSession();
  const [justMarked, setJustMarked] = useState(false);

  if (getErrorCode(error) === WORKER_ERROR.ACCOUNT_SUSPENDED) {
    return (
      <Layout narrow>
        <SuspendedNotice />
      </Layout>
    );
  }

  const canMark = session?.state === "open" && !session.myRecord;

  return (
    <Layout narrow>
      <h1 className="text-2xl font-medium tracking-tight text-ink-900 sm:text-3xl">Attendance</h1>

      <section aria-label="This Sunday" className="qc-card mt-6 p-4 sm:p-5">
        {isLoading ? (
          <LoadingState type="card" className="!p-0" />
        ) : error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-900">We could not load this Sunday.</p>
            <button type="button" onClick={() => refetch()} className="qc-btn-secondary">
              Try again
            </button>
          </div>
        ) : !session ? (
          <p className="text-sm text-ink-700">No attendance session right now.</p>
        ) : (
          <>
            {justMarked && session.myRecord && (
              <div role="status" className="mb-4 flex items-center gap-3 border-b border-ink-200 pb-4">
                <SuccessMark className="h-9 w-9 shrink-0 text-forest" />
                <p className="text-base font-medium text-ink-900">Attendance submitted.</p>
              </div>
            )}
            <SessionStatus session={session} />
            {canMark && <MarkAttendanceForm session={session} onMarked={() => setJustMarked(true)} />}
            {session.state === "closed" && !session.myRecord && (
              <p className="mt-3 text-sm text-ink-700">You were not marked for this Sunday.</p>
            )}
          </>
        )}
      </section>

      <AttendanceLog year={year} />
    </Layout>
  );
}
