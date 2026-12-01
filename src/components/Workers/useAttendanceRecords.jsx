import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import GenericModal from "../GenericModal";
import Tag from "../ui/Tag";
import { formatDistance, formatTime } from "../worker/attendanceDisplay";
import { queryKeys } from "../../queries/queryKeys";
import { invalidateAttendanceQueries, isAbsentStatus } from "../../services/attendance";
import {
  RECORD_ERROR,
  correctAttendance,
  correctionRequestSchema,
  lookupAttendanceRecords,
} from "../../services/attendanceRecords";
import { getErrorCode, isNetworkError } from "../../services/workerSelf";

const SOURCE = { self: "Self", hod: "HOD", admin: "Admin" };

const MESSAGE = {
  [RECORD_ERROR.CORRECTION_NOT_ALLOWED]: "You cannot correct this record.",
  [RECORD_ERROR.SESSION_CLOSED]: "Attendance has closed. Only a Super Admin can correct it now.",
  [RECORD_ERROR.NOTE_REQUIRED]: "Say why you are correcting this.",
  [RECORD_ERROR.REASON_REQUIRED]: "Select a reason.",
};

/**
 * How each marked worker on the page was marked. `available` is false until
 * the backend serves the lookup, so callers leave the column out.
 */
export function useAttendanceRecords({ date, workers }) {
  const ids = useMemo(
    () => (workers ?? []).filter((worker) => worker.attendance).map((worker) => String(worker.id)),
    [workers]
  );
  const query = useQuery({
    queryKey: queryKeys.attendanceRecords(date, ids.join(",")),
    queryFn: () => lookupAttendanceRecords(date, ids),
    enabled: Boolean(date) && ids.length > 0,
    staleTime: 60 * 1000,
    retry: false,
    placeholderData: (previous) => previous,
  });
  const byId = useMemo(
    () => new Map((query.data ?? []).map((record) => [record.workerId, record])),
    [query.data]
  );
  return { byId, available: !query.isError };
}

/** Source, time, location result and any correction for one worker's record. */
export function RecordDetail({ record, status }) {
  if (!record) return "-";
  const { correction } = record;
  // The location check only belongs to a Present record.
  const location = status && status !== "Present" ? null : record.location;
  return (
    <div className="space-y-1 whitespace-normal text-sm text-ink-700">
      <p>
        <span className="text-ink-900">{SOURCE[record.source]}</span>, {formatTime(record.markedAt)}
      </p>
      {location && (
        <p>
          {location.result === "pass" ? "At church" : "Outside"}, {formatDistance(location.distanceMeters)}
        </p>
      )}
      {record.flaggedForReview && <Tag tone="warning">Review location</Tag>}
      {correction && (
        <p title={correction.note}>
          Corrected {correction.from} to {correction.to} by {correction.by}
        </p>
      )}
    </div>
  );
}

/** Change a record that is already marked. A note is required. */
export function CorrectionDialog({ person, date, statusOptions, reasonOptions, onClose }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState({});
  const clearError = (field) => setErrors((current) => ({ ...current, [field]: undefined }));
  const [formError, setFormError] = useState("");

  const correct = useMutation({
    mutationFn: correctAttendance,
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.attendanceRecords() });
      invalidateAttendanceQueries(queryClient);
      toast.success("Attendance corrected.");
      onClose();
    },
    onError: (error) =>
      setFormError(
        isNetworkError(error)
          ? "No connection. Check your internet and try again."
          : MESSAGE[getErrorCode(error)] ?? "Could not correct the record. Try again."
      ),
  });

  const absent = isAbsentStatus(status);
  const choices = (statusOptions ?? []).filter(
    (option) => option.label.toLowerCase() !== String(person?.attendance ?? "").toLowerCase()
  );

  const submit = (event) => {
    event.preventDefault();
    setFormError("");
    const parsed = correctionRequestSchema.safeParse({
      workerId: String(person.id),
      date,
      status,
      reason: absent ? reason || null : null,
      note,
    });
    if (!parsed.success) {
      const next = {};
      for (const issue of parsed.error.issues) {
        next[issue.path[0]] ??= issue.path[0] === "status" ? "Choose a status" : issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    correct.mutate(parsed.data);
  };

  const error = (name) =>
    errors[name] && (
      <p id={`correction-${name}-error`} role="alert" className="mt-2 text-sm text-brick">
        {errors[name]}
      </p>
    );

  return (
    <GenericModal isOpen onClose={onClose} title={`Correct ${person.fullname}`} size="small">
      <form onSubmit={submit} noValidate className="space-y-4">
        <p className="text-sm text-ink-700">Marked {person.attendance}</p>
        <div>
          <label htmlFor="correction-status" className="qc-label">
            Change to
          </label>
          <select
            id="correction-status"
            data-autofocus
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              clearError("status");
            }}
            aria-invalid={Boolean(errors.status)}
            aria-describedby={errors.status ? "correction-status-error" : undefined}
            className="qc-input"
          >
            <option value="">Choose</option>
            {choices.map((option) => (
              <option key={option.value} value={option.label}>
                {option.label}
              </option>
            ))}
          </select>
          {error("status")}
        </div>
        {absent && (
          <div>
            <label htmlFor="correction-reason" className="qc-label">
              Reason
            </label>
            <select
              id="correction-reason"
              value={reason}
              onChange={(event) => {
              setReason(event.target.value);
              clearError("reason");
            }}
              aria-invalid={Boolean(errors.reason)}
              aria-describedby={errors.reason ? "correction-reason-error" : undefined}
              className="qc-input"
            >
              <option value="">Choose</option>
              {(reasonOptions ?? []).map((option) => (
                <option key={option.value} value={option.label}>
                  {option.label}
                </option>
              ))}
            </select>
            {error("reason")}
          </div>
        )}
        <div>
          <label htmlFor="correction-note" className="qc-label">
            Note
          </label>
          <textarea
            id="correction-note"
            rows={3}
            maxLength={300}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              clearError("note");
            }}
            aria-invalid={Boolean(errors.note)}
            aria-describedby={errors.note ? "correction-note-error" : undefined}
            className="qc-input"
          />
          {error("note")}
        </div>
        {formError && (
          <p role="alert" className="text-sm text-brick">
            {formError}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="qc-btn-ghost">
            Cancel
          </button>
          <button type="submit" disabled={correct.isPending} className="qc-btn-primary">
            {correct.isPending ? "Saving…" : "Save correction"}
          </button>
        </div>
      </form>
    </GenericModal>
  );
}
