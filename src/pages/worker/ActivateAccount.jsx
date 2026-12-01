import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import LoadingState from "../../components/LoadingState";
import {
  PasswordMatchIndicator,
  PasswordRequirementsList,
  usePasswordRequirements,
} from "../../components/PasswordHelper";
import { useActivationInvite } from "../../hooks/useWorkerSelfQueries";
import {
  WORKER_ERROR,
  activateAccount,
  getErrorCode,
  isNetworkError,
} from "../../services/workerSelf";
import { persistSession } from "../../utils/authSession";
import { WORKER_HOME_PATH } from "../../utils/routeObject";

/** What to say, and where to send the worker, for each way a link can fail. */
const BLOCKED = {
  [WORKER_ERROR.INVITE_EXPIRED]: {
    title: "This invitation has expired.",
    body: "Ask your Head of Department to send a new one.",
  },
  [WORKER_ERROR.INVITE_USED]: {
    title: "This invitation has already been used.",
    signIn: true,
  },
  [WORKER_ERROR.INVITE_INVALID]: {
    title: "This invitation link is not valid.",
    body: "Open the link from your invitation email again.",
  },
  [WORKER_ERROR.ACCOUNT_SUSPENDED]: {
    title: "Your account is suspended.",
    body: "Contact your Head of Department.",
  },
};

function Frame({ children }) {
  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <header className="border-b border-ink-200 bg-cream">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-5 sm:px-8">
          <img
            src="/logo.jpg"
            alt="Harvesters"
            width={120}
            height={48}
            className="h-12 w-auto select-none mix-blend-multiply"
          />
        </div>
      </header>
      <main id="main-content" className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}

function Blocked({ title, body, signIn = false }) {
  return (
    <div role="alert">
      <h1 className="text-2xl font-medium tracking-tight text-ink-900">{title}</h1>
      {body && <p className="mt-2 text-sm text-ink-700">{body}</p>}
      {signIn && (
        <Link to="/login" className="qc-btn-primary mt-6">
          Sign in
        </Link>
      )}
    </div>
  );
}

export default function ActivateAccount() {
  const { token } = useParams();
  const navigate = useNavigate();
  const invite = useActivationInvite(token);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const { allPassed } = usePasswordRequirements(password);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  const activation = useMutation({
    mutationFn: () => activateAccount(token, { password }),
    retry: false,
    onSuccess: ({ accessToken, user, permissionLevel }) => {
      persistSession(accessToken, user, { permissionLevel });
      navigate(WORKER_HOME_PATH, { replace: true });
    },
  });

  // The link can expire or be used between opening it and submitting.
  const blocked = BLOCKED[getErrorCode(invite.error)] ?? BLOCKED[getErrorCode(activation.error)];

  if (invite.isLoading) {
    return (
      <Frame>
        <LoadingState type="card" />
      </Frame>
    );
  }

  if (blocked) {
    return (
      <Frame>
        <Blocked {...blocked} />
      </Frame>
    );
  }

  if (invite.error) {
    return (
      <Frame>
        <div role="alert">
          <h1 className="text-2xl font-medium tracking-tight text-ink-900">
            We could not check your invitation.
          </h1>
          <button type="button" onClick={() => invite.refetch()} className="qc-btn-primary mt-6">
            Try again
          </button>
        </div>
      </Frame>
    );
  }

  const { worker } = invite.data;
  const inputType = showPassword ? "text" : "password";
  const submitError = activation.error
    ? isNetworkError(activation.error)
      ? "No connection. Your account was not activated."
      : activation.error.message
    : "";

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!allPassed || !passwordsMatch || activation.isPending) return;
    activation.mutate();
  };

  return (
    <Frame>
      <div className="qc-eyebrow">Account setup</div>
      <h1 className="mt-2 text-2xl font-medium tracking-tight text-ink-900 sm:text-3xl">
        Welcome, {worker.firstname}.
      </h1>
      <dl className="mt-4 space-y-1 text-sm">
        <div className="flex gap-2">
          <dt className="w-24 shrink-0 text-ink-500">Department</dt>
          <dd className="text-ink-900">{worker.department}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-24 shrink-0 text-ink-500">Email</dt>
          <dd className="break-all text-ink-900">{worker.email}</dd>
        </div>
      </dl>

      <form onSubmit={handleSubmit} className="mt-8 space-y-5" noValidate>
        <div>
          <label htmlFor="password" className="qc-label">
            Create password
          </label>
          <input
            id="password"
            name="password"
            type={inputType}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={activation.isPending}
            className="qc-input"
          />
          <PasswordRequirementsList password={password} />
        </div>

        <div>
          <label htmlFor="confirmPassword" className="qc-label">
            Confirm password
          </label>
          <input
            id="confirmPassword"
            name="confirmPassword"
            type={inputType}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            disabled={activation.isPending}
            className="qc-input"
          />
          <PasswordMatchIndicator password={password} confirmPassword={confirmPassword} />
        </div>

        <label className="flex min-h-touch items-center gap-3 text-sm text-ink-700">
          <input
            type="checkbox"
            checked={showPassword}
            onChange={(e) => setShowPassword(e.target.checked)}
            className="h-4 w-4 accent-ink-900"
          />
          Show password
        </label>

        {submitError && (
          <p role="alert" className="rounded-md border border-brick/40 bg-brick-50 px-4 py-3 text-sm text-ink-900">
            {submitError}
          </p>
        )}

        <button
          type="submit"
          disabled={!allPassed || !passwordsMatch || activation.isPending}
          className="qc-btn-primary w-full"
        >
          {activation.isPending ? "Activating…" : "Activate account"}
        </button>
      </form>
    </Frame>
  );
}
