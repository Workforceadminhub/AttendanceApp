/**
 * Mock scenarios: which state each mocked endpoint answers with.
 * Stored in sessionStorage so a reload keeps the chosen state.
 */
const SCENARIO_KEY = "mock:scenario";
const RECORD_KEY = "mock:record";
const ACCOUNTS_KEY = "mock:accounts";

export const SCENARIO_OPTIONS = {
  activation: {
    label: "Invitation link",
    options: [
      ["valid", "Valid"],
      ["expired", "Expired"],
      ["used", "Already used"],
      ["invalid", "Invalid"],
      ["suspended", "Suspended"],
    ],
  },
  account: {
    label: "Account",
    options: [
      ["active", "Active"],
      ["suspended", "Suspended"],
    ],
  },
  session: {
    label: "Sunday session",
    options: [
      ["open", "Open"],
      ["not_open", "Not open yet"],
      ["closed", "Closed"],
      ["none", "No session"],
    ],
  },
  submit: {
    label: "On submit",
    options: [
      ["ok", "Saves"],
      ["already_marked", "Already marked"],
      ["session_closed", "Session just closed"],
      ["offline", "No connection"],
      ["server_error", "Server error"],
    ],
  },
  location: {
    label: "Location",
    options: [
      ["inside", "At church"],
      ["outside", "Away from church"],
      ["low_accuracy", "Weak GPS signal"],
      ["denied", "Permission blocked"],
      ["unavailable", "Location off"],
      ["timeout", "Timed out"],
      ["device", "Use this device"],
    ],
  },
  accounts: {
    label: "Directory accounts",
    options: [
      ["mixed", "A mix of states"],
      ["none", "Nobody invited"],
      ["error", "Status fails to load"],
    ],
  },
  invite: {
    label: "On invite",
    options: [
      ["ok", "Sends"],
      ["some_skipped", "Some skipped"],
      ["forbidden", "Not allowed"],
      ["offline", "No connection"],
      ["server_error", "Server error"],
    ],
  },
  workspaces: {
    label: "Workspaces",
    options: [
      ["linked", "Leadership and worker"],
      ["single", "One workspace"],
      ["switch_fails", "Switch fails"],
    ],
  },
  history: {
    label: "History",
    options: [
      ["full", "A year of records"],
      ["empty", "Nothing yet"],
    ],
  },
};

export const DEFAULT_SCENARIO = Object.fromEntries(
  Object.entries(SCENARIO_OPTIONS).map(([key, { options }]) => [key, options[0][0]])
);

function read(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}

export function getScenario() {
  return { ...DEFAULT_SCENARIO, ...(read(SCENARIO_KEY) ?? {}) };
}

export function setScenario(patch) {
  const next = { ...getScenario(), ...patch };
  sessionStorage.setItem(SCENARIO_KEY, JSON.stringify(next));
  return next;
}

/** The record the mock worker submitted for the current session, if any. */
export function getSubmittedRecord() {
  return read(RECORD_KEY);
}

export function setSubmittedRecord(record) {
  sessionStorage.setItem(RECORD_KEY, JSON.stringify(record));
}

/** Accounts changed by a mock invite, keyed by worker id. */
export function getAccountOverrides() {
  return read(ACCOUNTS_KEY) ?? {};
}

export function setAccountOverride(account) {
  sessionStorage.setItem(
    ACCOUNTS_KEY,
    JSON.stringify({ ...getAccountOverrides(), [account.workerId]: account })
  );
}

export function resetMocks() {
  sessionStorage.removeItem(SCENARIO_KEY);
  sessionStorage.removeItem(RECORD_KEY);
  sessionStorage.removeItem(ACCOUNTS_KEY);
  sessionStorage.removeItem("mock:leadership");
}
