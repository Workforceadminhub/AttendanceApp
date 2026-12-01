import { useState } from "react";
import { addMonths, format } from "date-fns";
import { toast } from "react-toastify";
import Layout from "../../components/Layout";
import LoadingState from "../../components/LoadingState";
import { useConfirm } from "../../components/ui/ConfirmDialog";
import { useMyDepartment, useMyProfile, useUpdateMyProfile } from "../../hooks/useWorkerSelfQueries";
import { PROFILE_ERROR, profileUpdateSchema } from "../../services/workerProfile";
import { getErrorCode, isNetworkError } from "../../services/workerSelf";

const LOCK_MONTHS = 3;
const day = (value) => format(new Date(value), "d MMMM yyyy");

function Field({ label, value }) {
  return (
    <div className="py-3 sm:grid sm:grid-cols-3 sm:gap-4">
      <dt className="qc-label !mb-0">{label}</dt>
      <dd className="mt-1 break-words text-sm text-ink-900 sm:col-span-2 sm:mt-0">{value || "-"}</dd>
    </div>
  );
}

function EditForm({ profile, onDone }) {
  const confirm = useConfirm();
  const update = useUpdateMyProfile();
  const [values, setValues] = useState({
    phonenumber: profile.phonenumber ?? "",
    address: profile.address ?? "",
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");

  const set = (name) => (event) => setValues((prev) => ({ ...prev, [name]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setFormError("");
    const parsed = profileUpdateSchema.safeParse(values);
    if (!parsed.success) {
      const next = {};
      for (const issue of parsed.error.issues) next[issue.path[0]] ??= issue.message;
      setErrors(next);
      return;
    }
    setErrors({});
    const ok = await confirm({
      title: "Save your profile?",
      message: `You can change it again on ${day(addMonths(new Date(), LOCK_MONTHS))}.`,
      confirmLabel: "Save",
    });
    if (!ok) return;
    update.mutate(parsed.data, {
      onSuccess: () => {
        toast.success("Profile saved.");
        onDone();
      },
      onError: (error) => {
        if (getErrorCode(error) === PROFILE_ERROR.PROFILE_LOCKED) {
          const until = error.responseData?.lockedUntil;
          setFormError(
            until ? `You can change your profile again on ${day(until)}.` : "Your profile cannot be changed yet."
          );
        } else if (isNetworkError(error)) {
          setFormError("No connection. Check your internet and try again.");
        } else {
          setFormError("Could not save your profile. Try again.");
        }
      },
    });
  };

  return (
    <form onSubmit={submit} noValidate className="mt-4 space-y-4 border-t border-ink-200 pt-4">
      <div>
        <label htmlFor="profile-phone" className="qc-label">
          Phone number
        </label>
        <input
          id="profile-phone"
          name="phonenumber"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={values.phonenumber}
          onChange={set("phonenumber")}
          aria-invalid={Boolean(errors.phonenumber)}
          aria-describedby={errors.phonenumber ? "profile-phone-error" : undefined}
          className="qc-input"
        />
        {errors.phonenumber && (
          <p id="profile-phone-error" role="alert" className="mt-2 text-sm text-brick">
            {errors.phonenumber}
          </p>
        )}
      </div>
      <div>
        <label htmlFor="profile-address" className="qc-label">
          Address
        </label>
        <textarea
          id="profile-address"
          name="address"
          rows={3}
          autoComplete="street-address"
          value={values.address}
          onChange={set("address")}
          aria-invalid={Boolean(errors.address)}
          aria-describedby={errors.address ? "profile-address-error" : undefined}
          className="qc-input"
        />
        {errors.address && (
          <p id="profile-address-error" role="alert" className="mt-2 text-sm text-brick">
            {errors.address}
          </p>
        )}
      </div>
      {formError && (
        <p role="alert" className="text-sm text-brick">
          {formError}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onDone} className="qc-btn-ghost">
          Cancel
        </button>
        <button type="submit" disabled={update.isPending} className="qc-btn-primary">
          {update.isPending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}

function Department() {
  const { data } = useMyDepartment();
  if (!data?.members.length) return null;
  return (
    <section aria-labelledby="department-title" className="qc-card mt-6 p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="department-title" className="qc-section-title">
          {data.department}
        </h2>
        <span className="qc-num text-sm text-ink-700">{data.members.length}</span>
      </div>
      <ul className="mt-3 grid gap-x-6 gap-y-2 text-sm text-ink-900 sm:grid-cols-2">
        {data.members.map((member, index) => (
          <li key={`${member.firstname} ${member.lastname} ${index}`} className="break-words">
            {member.firstname} {member.lastname}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function WorkerProfile() {
  const profile = useMyProfile();
  const [editing, setEditing] = useState(false);
  const data = profile.data;
  const locked = Boolean(data?.lockedUntil && new Date(data.lockedUntil) > new Date());

  return (
    <Layout narrow>
      <h1 className="text-2xl font-medium tracking-tight text-ink-900 sm:text-3xl">Profile</h1>
      {profile.isLoading ? (
        <LoadingState type="card" className="mt-6 !p-0" />
      ) : profile.error ? (
        <div role="alert" className="qc-card mt-6 flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-ink-900">We could not load your profile.</p>
          <button type="button" onClick={() => profile.refetch()} className="qc-btn-secondary">
            Try again
          </button>
        </div>
      ) : (
        <>
          <section aria-label="Your details" className="qc-card mt-6 p-4 sm:p-5">
            <dl className="divide-y divide-ink-200">
              <Field label="Name" value={`${data.firstname} ${data.lastname}`.trim()} />
              <Field label="Email" value={data.email} />
              <Field label="Department" value={data.department} />
              <Field label="Team" value={data.team} />
              <Field label="Birthday" value={data.birthdate} />
              {!editing && (
                <>
                  <Field label="Phone number" value={data.phonenumber} />
                  <Field label="Address" value={data.address} />
                </>
              )}
            </dl>
            {editing ? (
              <EditForm profile={data} onDone={() => setEditing(false)} />
            ) : locked ? (
              <p className="mt-4 border-t border-ink-200 pt-4 text-sm text-ink-700">
                You can change your phone number and address again on {day(data.lockedUntil)}.
              </p>
            ) : (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="qc-btn-secondary mt-4 w-full sm:w-auto"
              >
                Edit phone and address
              </button>
            )}
          </section>
          <Department />
        </>
      )}
    </Layout>
  );
}
