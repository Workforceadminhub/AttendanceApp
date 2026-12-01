import { useMemo } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Layout from "../../components/Layout";
import LoadingState from "../../components/LoadingState";
import { Stat } from "../../components/ui";
import Announcements from "../../components/worker/Announcements";
import SessionStatus from "../../components/worker/SessionStatus";
import SuspendedNotice from "../../components/worker/SuspendedNotice";
import { useCurrentSession, useMyAttendance } from "../../hooks/useWorkerSelfQueries";
import { WORKER_ERROR, getErrorCode } from "../../services/workerSelf";
import { getSessionUser } from "../../utils/authSession";

/**
 * Chart series, in stacking order. Colours are checked for colour-blind
 * separation on white; green and red are kept apart by the blue between them.
 */
const SERIES = [
  { key: "Present", color: "#3F8A3A" },
  { key: "Online", color: "#3B78C4" },
  { key: "Absent", color: "#A8311E" },
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function byMonth(records) {
  const rows = MONTHS.map((month) => ({ month, Present: 0, Online: 0, Absent: 0 }));
  for (const record of records) {
    const row = rows[Number(record.date.slice(5, 7)) - 1];
    if (row) row[record.status] += 1;
  }
  return rows;
}

function MonthTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="qc-card px-3 py-2 text-xs shadow-sm">
      <div className="font-medium text-ink-900">{label}</div>
      {payload.map((item) => (
        <div key={item.dataKey} className="mt-1 flex items-center gap-2 text-ink-700">
          <span aria-hidden="true" className="h-2 w-2" style={{ backgroundColor: item.color }} />
          {item.dataKey}
          <span className="qc-num ml-auto pl-4 text-ink-900">{item.value}</span>
        </div>
      ))}
    </div>
  );
}

function YearChart({ records, year }) {
  const rows = useMemo(() => byMonth(records), [records]);
  return (
    <section aria-labelledby="year-chart-title" className="qc-card mt-6 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="year-chart-title" className="qc-section-title">
          {year} by month
        </h2>
        <ul className="flex gap-4 text-xs text-ink-700">
          {SERIES.map(({ key, color }) => (
            <li key={key} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2 w-2" style={{ backgroundColor: color }} />
              {key}
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-4 h-56" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 0, bottom: 0, left: -28 }} barCategoryGap="30%">
            <CartesianGrid vertical={false} stroke="#E5E5E0" />
            <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#6B6B66" }} interval={0} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#6B6B66" }} />
            <Tooltip content={<MonthTooltip />} cursor={{ fill: "#0A0E1A", fillOpacity: 0.04 }} />
            {SERIES.map(({ key, color }) => (
              <Bar
                key={key}
                dataKey={key}
                stackId="status"
                fill={color}
                stroke="#FFFFFF"
                strokeWidth={1}
                maxBarSize={20}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Attendance in {year} by month</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            {SERIES.map(({ key }) => (
              <th key={key} scope="col">
                {key}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.month}>
              <th scope="row">{row.month}</th>
              {SERIES.map(({ key }) => (
                <td key={key}>{row[key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function WorkerHome() {
  const year = new Date().getFullYear();
  const user = getSessionUser();
  const session = useCurrentSession();
  const attendance = useMyAttendance(year);

  const suspended = [session.error, attendance.error].some(
    (error) => getErrorCode(error) === WORKER_ERROR.ACCOUNT_SUSPENDED
  );
  if (suspended) {
    return (
      <Layout narrow>
        <SuspendedNotice />
      </Layout>
    );
  }

  const name =
    [user?.firstname, user?.lastname].filter(Boolean).join(" ") || user?.fullname || "";
  const summary = attendance.data?.summary;
  const records = attendance.data?.records ?? [];
  const current = session.data;
  const canMark = current?.state === "open" && !current.myRecord;

  return (
    <Layout narrow>
      <p className="qc-eyebrow">{format(new Date(), "EEEE d MMMM yyyy")}</p>
      {name && (
        <h1 className="mt-1 text-2xl font-medium tracking-tight text-ink-900 sm:text-3xl">{name}</h1>
      )}

      <section aria-label="This Sunday" className="qc-card mt-6 p-4 sm:p-5">
        {session.isLoading ? (
          <LoadingState type="card" className="!p-0" />
        ) : session.error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-900">We could not load this Sunday.</p>
            <button type="button" onClick={() => session.refetch()} className="qc-btn-secondary">
              Try again
            </button>
          </div>
        ) : current ? (
          <>
            <SessionStatus session={current} />
            {canMark && (
              <Link to="/me/attendance" className="qc-btn-primary mt-4 w-full sm:w-auto">
                Mark attendance
              </Link>
            )}
          </>
        ) : (
          <p className="text-sm text-ink-700">No attendance session right now.</p>
        )}
      </section>

      <Announcements />

      {attendance.error ? (
        <div role="alert" className="qc-card mt-6 flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-ink-900">We could not load your attendance.</p>
          <button type="button" onClick={() => attendance.refetch()} className="qc-btn-secondary">
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat eyebrow="Marked" value={summary?.marked} loading={attendance.isLoading} />
            <Stat eyebrow="Present" value={summary?.present} loading={attendance.isLoading} />
            <Stat eyebrow="Absent" value={summary?.absent} loading={attendance.isLoading} />
            <Stat eyebrow="Online" value={summary?.online} loading={attendance.isLoading} />
          </div>
          {records.length > 0 && <YearChart records={records} year={year} />}
        </>
      )}
    </Layout>
  );
}
