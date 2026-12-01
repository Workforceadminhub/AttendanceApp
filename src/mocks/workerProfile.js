import { getMockState, getScenario, setMockState } from "./scenarios";
import { MOCK_USER, fail } from "./workerSelfService";

/**
 * Mock routes for a worker's own profile and department list
 * (docs/api/worker-self-service-contract.md).
 */

export const PROFILE_LOCK_MONTHS = 3;

const BASE = {
  firstname: MOCK_USER.firstname,
  lastname: MOCK_USER.lastname,
  email: MOCK_USER.email,
  department: MOCK_USER.department,
  team: MOCK_USER.team,
  birthdate: "14 March",
  phonenumber: "0803 555 0142",
  address: "12 Adeola Close, Gbagada, Lagos",
  lockedUntil: null,
};

const MEMBERS = [
  ["Adaeze", "Okafor"],
  ["Bolaji", "Adewale"],
  ["Chidinma", "Eze"],
  ["Damilola", "Ogunleye"],
  ["Emeka", "Nwosu"],
  ["Funmilayo", "Bello"],
  ["Ibrahim", "Lawal"],
  ["Kemi", "Adebayo"],
  ["Tunde", "Bakare"],
].map(([firstname, lastname]) => ({ firstname, lastname }));

function monthsFrom(now, months) {
  const d = new Date(now);
  d.setMonth(d.getMonth() + months);
  return d.toISOString();
}

function currentProfile(now = new Date()) {
  const saved = getMockState("profile");
  if (saved) return saved;
  return getScenario().profile === "locked"
    ? { ...BASE, lockedUntil: monthsFrom(now, 2) }
    : BASE;
}

export const workerProfileRoutes = [
  {
    method: "GET",
    pattern: /^\/api\/hub\/me\/profile$/,
    handler: () => ({ success: true, data: currentProfile() }),
  },
  {
    method: "PATCH",
    pattern: /^\/api\/hub\/me\/profile$/,
    handler: ({ data }) => {
      if (getScenario().profile === "save_fails") {
        throw fail(500, undefined, "Something went wrong. Please try again.");
      }
      const profile = currentProfile();
      if (profile.lockedUntil && Date.parse(profile.lockedUntil) > Date.now()) {
        throw fail(409, "PROFILE_LOCKED", "Your profile cannot be changed yet.", {
          lockedUntil: profile.lockedUntil,
        });
      }
      const next = {
        ...profile,
        phonenumber: data.phonenumber,
        address: data.address,
        lockedUntil: monthsFrom(new Date(), PROFILE_LOCK_MONTHS),
      };
      setMockState("profile", next);
      return { success: true, data: next };
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/hub\/me\/department$/,
    handler: () => ({ success: true, data: { department: MOCK_USER.department, members: MEMBERS } }),
  },
];
