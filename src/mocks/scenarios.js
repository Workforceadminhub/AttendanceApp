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
  profile: {
    label: "Profile",
    options: [
      ["editable", "Can edit"],
      ["locked", "Locked"],
      ["save_fails", "Save fails"],
    ],
  },
  content: {
    label: "Sermons and announcements",
    options: [
      ["some", "Some posted"],
      ["empty", "Nothing posted"],
      ["error", "Fails to load"],
    ],
  },
  records: {
    label: "Marked by",
    options: [
      ["mixed", "A mix of sources"],
      ["error", "Fails to load"],
    ],
  },
  correction: {
    label: "On correction",
    options: [
      ["ok", "Saves"],
      ["closed", "Session closed"],
      ["forbidden", "Not allowed"],
    ],
  },
  roles: {
    label: "On role change",
    options: [
      ["ok", "Saves"],
      ["no_account", "Worker has no account"],
      ["forbidden", "Not allowed"],
    ],
  },
  settings: {
    label: "On settings save",
    options: [
      ["ok", "Saves"],
      ["server_error", "Server error"],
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

/** Anything else a mock remembers for the browser session, under "mock:<name>". */
export function getMockState(name, fallback = null) {
  return read(`mock:${name}`) ?? fallback;
}

export function setMockState(name, value) {
  sessionStorage.setItem(`mock:${name}`, JSON.stringify(value));
}

export function resetMocks() {
  Object.keys(sessionStorage)
    .filter((key) => key.startsWith("mock:"))
    .forEach((key) => sessionStorage.removeItem(key));
}
