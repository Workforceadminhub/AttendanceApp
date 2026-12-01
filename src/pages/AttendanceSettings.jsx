import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import Layout from "../components/Layout";
import LoadingState from "../components/LoadingState";
import { Tag } from "../components/ui";
import { useConfirm } from "../components/ui/ConfirmDialog";
import { formatSessionDate, formatTime } from "../components/worker/attendanceDisplay";
import { useSuperAdminOnly } from "../hooks/useSuperAdminOnly";
import { queryKeys } from "../queries/queryKeys";
import {
  attendanceSettingsSchema,
  fetchAttendanceSettings,
  fetchSessionControl,
  overrideSession,
  saveAttendanceSettings,
} from "../services/attendanceSettings";
import { isNetworkError } from "../services/workerSelf";
import { getCurrentLocation } from "../utils/geolocation";

const STATE_TAG = {
  open: { tone: "live", label: "Open", live: true },
  not_open: { tone: "neutral", label: "Not open" },
  closed: { tone: "neutral", label: "Closed" },
};

const describe = (error, fallback) =>
  isNetworkError(error) ? "No connection. Check your internet and try again." : fallback;

function SessionControl() {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const control = useQuery({ queryKey: queryKeys.sessionControl(), queryFn: fetchSessionControl });
  const override = useMutation({
    mutationFn: overrideSession,
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.sessionControl(), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.myAttendanceSession() });
    },
    onError: (error) => toast.error(describe(error, "Could not change the session. Try again.")),
  });

  const change = async (state) => {
    const ask = {
      open: { title: "Open attendance now?", message: "Workers can mark until you close it.", confirmLabel: "Open" },
      closed: { title: "Close attendance now?", message: "Workers will not be able to mark.", confirmLabel: "Close", danger: true },
    }[state];
    if (ask && !(await confirm(ask))) return;
    override.mutate(state);
  };

  const session = control.data?.session;
  const tag = session ? STATE_TAG[session.state] : null;

  return (
    <section aria-labelledby="session-title" className="qc-card mt-6 p-4 sm:p-5">
      <h2 id="session-title" className="qc-section-title">
        This Sunday
      </h2>
      {control.isLoading ? (
        <LoadingState type="card" className="mt-3 !p-0" />
      ) : control.error ? (
        <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-900">We could not load the session.</p>
          <button type="button" onClick={() => control.refetch()} className="qc-btn-secondary">
            Try again
          </button>
        </div>
      ) : !session ? (
        <p className="mt-3 text-sm text-ink-700">No attendance session right now.</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <p className="text-lg font-medium text-ink-900">{formatSessionDate(session.date)}</p>
            <Tag tone={tag.tone} live={tag.live}>
              {tag.label}
            </Tag>
          </div>
          <p className="mt-1 text-sm text-ink-700">
            {control.data.override
              ? `${control.data.override === "open" ? "Opened" : "Closed"} by hand`
              : `${formatTime(session.opensAt)} to ${formatTime(session.closesAt)}`}
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            {session.state !== "open" && (
              <button type="button" disabled={override.isPending} onClick={() => change("open")} className="qc-btn-primary">
                Open now
              </button>
            )}
            {session.state === "open" && (
              <button type="button" disabled={override.isPending} onClick={() => change("closed")} className="qc-btn-danger">
                Close now
              </button>
            )}
            {control.data.override && (
              <button type="button" disabled={override.isPending} onClick={() => change(null)} className="qc-btn-secondary">
                Back to schedule
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

const FIELDS = [
  { name: "latitude", label: "Latitude", path: "geofence.latitude", step: "any", inputMode: "decimal" },
  { name: "longitude", label: "Longitude", path: "geofence.longitude", step: "any", inputMode: "decimal" },
  { name: "radiusMeters", label: "Radius (m)", path: "geofence.radiusMeters", step: "1", inputMode: "numeric" },
  { name: "maxAccuracyMeters", label: "Accuracy limit (m)", path: "geofence.maxAccuracyMeters", step: "1", inputMode: "numeric" },
];

const toForm = ({ geofence, schedule }) => ({
  latitude: String(geofence.latitude),
  longitude: String(geofence.longitude),
  radiusMeters: String(geofence.radiusMeters),
  maxAccuracyMeters: String(geofence.maxAccuracyMeters),
  opensAt: schedule.opensAt,
  closesAt: schedule.closesAt,
});

const num = (value) => (value.trim() === "" ? Number.NaN : Number(value));

function SettingsForm({ settings }) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState(() => toForm(settings));
  const [errors, setErrors] = useState({});
  const [locating, setLocating] = useState(false);

  const save = useMutation({
    mutationFn: saveAttendanceSettings,
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.attendanceSettings(), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.sessionControl() });
      toast.success("Settings saved.");
    },
    onError: (error) => toast.error(describe(error, "Could not save the settings. Try again.")),
  });

  const set = (name) => (event) => setValues((prev) => ({ ...prev, [name]: event.target.value }));

  const useMyLocation = async () => {
    setLocating(true);
    try {
      const here = await getCurrentLocation();
      setValues((prev) => ({
        ...prev,
        latitude: here.latitude.toFixed(6),
        longitude: here.longitude.toFixed(6),
      }));
    } catch {
      toast.error("Could not read your location.");
    } finally {
      setLocating(false);
    }
  };

  const submit = (event) => {
    event.preventDefault();
    const parsed = attendanceSettingsSchema.safeParse({
      geofence: {
        latitude: num(values.latitude),
        longitude: num(values.longitude),
        radiusMeters: num(values.radiusMeters),
        maxAccuracyMeters: num(values.maxAccuracyMeters),
      },
      schedule: { opensAt: values.opensAt, closesAt: values.closesAt },
    });
    if (!parsed.success) {
      const next = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join(".");
        next[key] ??= issue.code === "invalid_type" ? "Enter a number" : issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  };

  const field = ({ name, label, path, type = "number", ...rest }) => (
    <div key={name}>
      <label htmlFor={`settings-${name}`} className="qc-label">
        {label}
      </label>
      <input
        id={`settings-${name}`}
        name={name}
        type={type}
        autoComplete="off"
        value={values[name]}
        onChange={set(name)}
        aria-invalid={Boolean(errors[path])}
        aria-describedby={errors[path] ? `settings-${name}-error` : undefined}
        className="qc-input"
        {...rest}
      />
      {errors[path] && (
        <p id={`settings-${name}-error`} role="alert" className="mt-2 text-sm text-brick">
          {errors[path]}
        </p>
      )}
    </div>
  );

  return (
    <form onSubmit={submit} noValidate>
      <section aria-labelledby="hours-title" className="qc-card mt-6 p-4 sm:p-5">
        <h2 id="hours-title" className="qc-section-title">
          Sunday hours
        </h2>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {field({ name: "opensAt", label: "Opens", path: "schedule.opensAt", type: "time" })}
          {field({ name: "closesAt", label: "Closes", path: "schedule.closesAt", type: "time" })}
        </div>
      </section>

      <section aria-labelledby="geofence-title" className="qc-card mt-6 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="geofence-title" className="qc-section-title">
            Church location
          </h2>
          <button type="button" onClick={useMyLocation} disabled={locating} className="qc-btn-secondary">
            {locating ? "Locating…" : "Use my location"}
          </button>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">{FIELDS.map(field)}</div>
      </section>

      <div className="mt-6 flex justify-end">
        <button type="submit" disabled={save.isPending} className="qc-btn-primary w-full sm:w-auto">
          {save.isPending ? "Saving…" : "Save settings"}
        </button>
      </div>
    </form>
  );
}

export default function AttendanceSettings() {
  const allowed = useSuperAdminOnly();
  const settings = useQuery({
    queryKey: queryKeys.attendanceSettings(),
    queryFn: fetchAttendanceSettings,
    enabled: allowed,
  });
  if (!allowed) return null;

  return (
    <Layout narrow>
      <h1 className="text-2xl font-medium tracking-tight text-ink-900 sm:text-3xl">Attendance settings</h1>
      <SessionControl />
      {settings.isLoading ? (
        <LoadingState type="card" className="mt-6 !p-0" />
      ) : settings.error ? (
        <div role="alert" className="qc-card mt-6 flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-ink-900">We could not load the settings.</p>
          <button type="button" onClick={() => settings.refetch()} className="qc-btn-secondary">
            Try again
          </button>
        </div>
      ) : (
        <SettingsForm settings={settings.data} />
      )}
    </Layout>
  );
}
