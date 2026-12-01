import { format } from "date-fns";
import { useAnnouncements } from "../../hooks/useWorkerSelfQueries";

/** Renders nothing while loading, on error or when there is nothing to read. */
export default function Announcements() {
  const { data } = useAnnouncements();
  if (!data?.length) return null;
  return (
    <section aria-labelledby="announcements-title" className="mt-6">
      <h2 id="announcements-title" className="qc-section-title">
        Announcements
      </h2>
      <ul className="mt-3 space-y-3">
        {data.map((item) => (
          <li key={item.id} className="qc-card p-4 sm:p-5">
            <p className="qc-eyebrow">{format(new Date(item.publishedAt), "d MMM yyyy")}</p>
            <h3 className="mt-1 font-medium text-ink-900">{item.title}</h3>
            <p className="mt-1 whitespace-pre-line break-words text-sm text-ink-700">{item.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
