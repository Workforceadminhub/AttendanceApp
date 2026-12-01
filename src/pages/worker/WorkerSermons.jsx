import { format, parseISO } from "date-fns";
import Layout from "../../components/Layout";
import LoadingState from "../../components/LoadingState";
import { useSermons } from "../../hooks/useWorkerSelfQueries";

export default function WorkerSermons() {
  const sermons = useSermons();
  return (
    <Layout narrow>
      <h1 className="text-2xl font-medium tracking-tight text-ink-900 sm:text-3xl">Sermons</h1>
      {sermons.isLoading ? (
        <LoadingState type="card" className="mt-6 !p-0" />
      ) : sermons.error ? (
        <div role="alert" className="qc-card mt-6 flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-ink-900">We could not load the sermons.</p>
          <button type="button" onClick={() => sermons.refetch()} className="qc-btn-secondary">
            Try again
          </button>
        </div>
      ) : sermons.data.length === 0 ? (
        <p className="mt-6 text-sm text-ink-700">No sermons yet.</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {sermons.data.map((sermon) => (
            <li
              key={sermon.id}
              className="qc-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
            >
              <div className="min-w-0">
                <h2 className="break-words font-medium text-ink-900">{sermon.title}</h2>
                <p className="mt-1 text-sm text-ink-700">
                  {[sermon.preacher, format(parseISO(sermon.date), "d MMM yyyy")].filter(Boolean).join(", ")}
                </p>
              </div>
              <a
                href={sermon.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Watch ${sermon.title} on YouTube, opens in a new tab`}
                className="qc-btn-secondary w-full shrink-0 sm:w-auto"
              >
                Watch
              </a>
            </li>
          ))}
        </ul>
      )}
    </Layout>
  );
}
