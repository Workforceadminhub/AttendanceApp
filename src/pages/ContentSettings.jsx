import { useState } from "react";
import { format, parseISO } from "date-fns";
import { toast } from "react-toastify";
import Layout from "../components/Layout";
import LoadingState from "../components/LoadingState";
import { useConfirm } from "../components/ui/ConfirmDialog";
import { useSuperAdminOnly } from "../hooks/useSuperAdminOnly";
import { useAnnouncements, useContentMutations, useSermons } from "../hooks/useWorkerSelfQueries";
import { announcementInputSchema, sermonInputSchema } from "../services/workerContent";
import { isNetworkError } from "../services/workerSelf";

const describe = (error, fallback) =>
  isNetworkError(error) ? "No connection. Check your internet and try again." : fallback;

const today = () => format(new Date(), "yyyy-MM-dd");

const KINDS = {
  sermons: {
    title: "Sermons",
    noun: "sermon",
    schema: sermonInputSchema,
    empty: () => ({ title: "", youtubeUrl: "", preacher: "", date: today() }),
    toBody: (v) => ({ ...v, preacher: v.preacher.trim() || null }),
    fields: [
      { name: "title", label: "Title" },
      { name: "youtubeUrl", label: "YouTube link", type: "url", inputMode: "url", placeholder: "https://youtu.be/…" },
      { name: "preacher", label: "Preacher" },
      { name: "date", label: "Date", type: "date" },
    ],
    line: (item) => [item.preacher, format(parseISO(item.date), "d MMM yyyy")].filter(Boolean).join(", "),
  },
  announcements: {
    title: "Announcements",
    noun: "announcement",
    schema: announcementInputSchema,
    empty: () => ({ title: "", body: "" }),
    toBody: (v) => v,
    fields: [
      { name: "title", label: "Title" },
      { name: "body", label: "Message", multiline: true },
    ],
    line: (item) => format(new Date(item.publishedAt), "d MMM yyyy"),
  },
};

function ContentSection({ kind, query }) {
  const config = KINDS[kind];
  const confirm = useConfirm();
  const { create, remove } = useContentMutations(kind);
  const [values, setValues] = useState(config.empty);
  const [errors, setErrors] = useState({});

  const set = (name) => (event) => setValues((prev) => ({ ...prev, [name]: event.target.value }));

  const submit = (event) => {
    event.preventDefault();
    const parsed = config.schema.safeParse(config.toBody(values));
    if (!parsed.success) {
      const next = {};
      for (const issue of parsed.error.issues) next[issue.path[0]] ??= issue.message;
      setErrors(next);
      return;
    }
    setErrors({});
    create.mutate(parsed.data, {
      onSuccess: () => {
        setValues(config.empty());
        toast.success(`${config.title.slice(0, -1)} added.`);
      },
      onError: (error) => toast.error(describe(error, `Could not add the ${config.noun}. Try again.`)),
    });
  };

  const onRemove = async (item) => {
    const ok = await confirm({
      title: `Delete this ${config.noun}?`,
      message: item.title,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    remove.mutate(item.id, {
      onSuccess: () => toast.success(`${config.title.slice(0, -1)} deleted.`),
      onError: (error) => toast.error(describe(error, `Could not delete the ${config.noun}. Try again.`)),
    });
  };

  return (
    <section aria-labelledby={`${kind}-heading`} className="qc-card mt-6 p-4 sm:p-5">
      <h2 id={`${kind}-heading`} className="qc-section-title">
        {config.title}
      </h2>
      <form onSubmit={submit} noValidate className="mt-3 grid gap-3 sm:grid-cols-2">
        {config.fields.map(({ name, label, multiline, ...rest }) => {
          const id = `${kind}-${name}`;
          const Input = multiline ? "textarea" : "input";
          return (
            <div key={name} className={multiline ? "sm:col-span-2" : undefined}>
              <label htmlFor={id} className="qc-label">
                {label}
              </label>
              <Input
                id={id}
                name={name}
                autoComplete="off"
                rows={multiline ? 4 : undefined}
                value={values[name]}
                onChange={set(name)}
                aria-invalid={Boolean(errors[name])}
                aria-describedby={errors[name] ? `${id}-error` : undefined}
                className="qc-input"
                {...rest}
              />
              {errors[name] && (
                <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-brick">
                  {errors[name]}
                </p>
              )}
            </div>
          );
        })}
        <div className="sm:col-span-2 sm:flex sm:justify-end">
          <button type="submit" disabled={create.isPending} className="qc-btn-primary w-full sm:w-auto">
            {create.isPending ? "Adding…" : `Add ${config.noun}`}
          </button>
        </div>
      </form>

      {query.isLoading ? (
        <LoadingState type="card" className="mt-4 !p-0" />
      ) : query.error ? (
        <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-ink-200 pt-4">
          <p className="text-sm text-ink-900">We could not load the {config.title.toLowerCase()}.</p>
          <button type="button" onClick={() => query.refetch()} className="qc-btn-secondary">
            Try again
          </button>
        </div>
      ) : query.data.length > 0 ? (
        <ul className="mt-4 divide-y divide-ink-200 border-t border-ink-200">
          {query.data.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="break-words text-sm font-medium text-ink-900">{item.title}</p>
                <p className="text-sm text-ink-700">{config.line(item)}</p>
              </div>
              <button
                type="button"
                onClick={() => onRemove(item)}
                disabled={remove.isPending}
                aria-label={`Delete ${item.title}`}
                className="qc-btn-ghost shrink-0 text-brick"
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export default function ContentSettings() {
  const allowed = useSuperAdminOnly();
  const sermons = useSermons();
  const announcements = useAnnouncements();
  if (!allowed) return null;
  return (
    <Layout narrow>
      <h1 className="text-2xl font-medium tracking-tight text-ink-900 sm:text-3xl">
        Sermons and announcements
      </h1>
      <ContentSection kind="announcements" query={announcements} />
      <ContentSection kind="sermons" query={sermons} />
    </Layout>
  );
}
