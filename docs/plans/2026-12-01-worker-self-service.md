# Worker Self-Service: Frontend Plan and Decisions

**Goal:** Workers activate an account from an invitation, sign in, and mark their own Sunday attendance. HOD and admin views stay as they are.

**Approach:** Contract first. Each feature gets a service file in `src/services/` with zod request and response schemas, built against a mock layer. The backend engineer implements the same contract in WorkersHub, then mocks are removed one endpoint at a time.

**Contract for backend:** `docs/api/worker-self-service-contract.md`

**Where it runs:** `dev.hiccgbagada.com` (branch `dev`), dev API `https://ji3o9i2bk6.execute-api.eu-west-1.amazonaws.com`.

---

## Decisions (confirmed 2026-12-01)

| Area | Decision |
|------|----------|
| Pass ID login | Kept during the transition, alongside email and password |
| Attendance session | One per Sunday |
| Open and close | Scheduled times, admin can override |
| Unmarked workers | Stay unmarked, never auto-marked Absent |
| Corrections | HOD and above |
| Absent reasons | The existing 22 reasons, no "Other" option |
| "Watched online" reason | Unchanged, works as it does today |
| Platform | Installable web app (PWA), no native app |
| Geofence shape | One circle |
| Branches | Gbagada only |
| Poor GPS accuracy | No fallback, worker retries |
| Suspected fake location | Flag for review, do not block |
| Location data stored | Pass or fail and distance only, no coordinates |
| HOD marking others | No location check. An HOD marking themselves Present is checked |
| Roles per account | Worker is automatic and not counted, plus up to two leadership roles |
| Existing extra roles | All kept as they are |
| Role assignment | Super Admin only |
| Worker ID | The existing internal ID |
| Default workspace | The last one used |
| Worker without email | Cannot be invited, email is required |
| Email verification | Opening the invitation link is enough |
| Bulk invite | Yes, select many |
| Profile edits | Whole profile locks for 3 months after one save, admins can edit on the worker's behalf |
| Directory for workers | Own department, names only |
| Sermons | YouTube links |
| Announcements | Super Admin to everyone |
| Marking ahead | No, only while the session is open |
| Marking after close | Super Admin only |
| Online in totals | Counted as it is today |
| Rollout | Everyone at once |
| Suspended worker | Blocked with a message |

## Still open (PM)

- Confirm no worker currently sits in two departments.
- A person who leads one department and serves in another.
- Linking existing admin accounts to worker records.
- Session open and close times.
- Geofence radius and the GPS accuracy threshold.
- Reminders to mark attendance (treated as out of scope).

---

## Slices

| # | Scope | Status |
|---|-------|--------|
| 1 | Contracts, mock layer, activation link, worker home, worker attendance with Absent and Online | PR #204 |
| 2 | Present with geolocation and every failure state. `Permissions-Policy: geolocation=(self)` in `vercel.json` and `index.html` | PR #205 |
| 3 | Directory account status column, Invite, Resend, bulk invite | PR #206 |
| 4 | `WORKER` role in the main shell, multi-role session, workspace switcher, route guards | Built |
| 5 | Profile view and edit, geofence and session settings, source column, corrections, role assignment, sermons, announcements | |

## Slice 1 detail

Routes:

- `/activate/:token` - public. Checks the token, sets a password, signs the worker in.
- `/me` - worker home: name, date, this Sunday's session, four totals, monthly chart for the year.
- `/me/attendance` - mark Absent (with reason) or Online, then the log of marked Sundays.

Files:

- `src/services/workerSelf.js` - zod schemas and API calls.
- `src/mocks/` - mock routes, loaded only when `REACT_APP_USE_MOCKS` is `"true"`.
- `src/pages/worker/` - the three screens.
- `src/components/dev/MockScenarioPicker.jsx` - switches mock states. Never in a production build.

Mock flag: `REACT_APP_USE_MOCKS`. Defaults to on for local dev and Vercel preview deploys (which includes `dev`), off in production. Set it to `false` to hit the real API. Only the worker self-service endpoints are mocked, everything else calls the real API.

Mobile decisions:

- Totals: 2 by 2 grid on phones, 4 across from `sm`.
- Status choice: full-width stacked options, 44px minimum touch target.
- Reason: native `<select>`, so phones use the system picker.
- Log: stacked rows, no table.
- Primary action: full-width button directly under the form, no sticky bar needed for a two-field form.
- Navigation: two tabs under the header (Home, Attendance).

## Slice 2 detail

Present is the first option on `/me/attendance`. On submit the device takes one fresh high-accuracy reading (`src/utils/geolocation.js`), sends it with the request, and the server decides. Coordinates are never kept on the device or the server.

States handled, each with a retry:

- Device: permission blocked, location off or unavailable, timed out, browser has no geolocation.
- Server: outside the circle (shows the distance), reading not precise enough.
- After any of these the worker can still mark Online or Absent.

Mocks: the "Location" row in the Mock data panel picks the state. "Use this device" asks the real browser for location and measures against a placeholder centre in `src/mocks/location.js`.

Not in this slice: admin view of the result and the fake-location review flag (slice 5), geofence settings screen (slice 5).

## Slice 3 detail

An "Account" column on the three worker directories (`/workers/super-admin`, `/church-admin/workers`, `/department/:departmentRoute/workers`), from one shared hook, `src/components/Workers/useWorkerAccounts.jsx`.

- Status: Not invited, Invited, Invite expired, Active, Suspended. A worker without an email shows "No email" and cannot be invited.
- Invite (never invited) and Resend (invited or expired) sit next to the status. Active and suspended accounts have no action.
- Bulk: select rows, then "Send account invites (n)". Only never-invited and expired workers are counted (a worker whose invite is still valid is left to the per-row Resend), a confirmation says how many are left out, and the result says how many were sent and skipped. The church admin directory has no row selection, so it has per-row invites only.
- Status comes from a separate lookup for the visible rows, so the existing worker list endpoints do not change. If it fails the column shows a hyphen and the rest of the directory still works.
- Mobile: the directories are already horizontally scrolling tables. The column is added to them as is.

Assumption to confirm with the PM: HOD and above may invite, within their own scope. Sub-team admins see the status only. The server enforces it.

Mocks: the "Directory accounts" and "On invite" rows in the Mock data panel. Status is derived from each real worker id, and a mock invite is remembered for the browser session.

Not in this slice: suspending or reactivating an account, changing a worker's email from the column.

## Slice 4 detail

Worker pages now sit in the main app shell, and one account can move between its roles.

- Workspaces: `GET /session/workspaces` lists the roles, `POST /session/workspace` switches. A token stays scoped to one role and a switch returns a fresh sign-in, so the rest of the app is untouched. Service `src/services/workspaces.js`, hook `src/hooks/useWorkspaces.js`.
- Header: a worker gets Home and Attendance. With more than one workspace the role chip becomes a "Switch to" menu. With one, or if the list fails to load, it stays a plain chip.
- Switching replaces the session, clears every cached query and lands on the new role's home page. A failed switch leaves the session as it was and says so.
- Route guard (`src/components/PrivateRoute.jsx`): a Worker session opens only `/me` and below, every other role opens everything else. A wrong address redirects to the session's home page.
- Default workspace is the last one used. The server remembers it and sign-in returns it.
- Mobile: the switch is a "Switch to" group in the menu sheet, full-width rows. Worker links are in the same sheet.

Mocks: the "Workspaces" row in the Mock data panel (linked, single, switch fails). The leadership workspace is the real session that is signed in. Switching to Worker sets it aside and signs in the mock worker, switching back restores it.

Not in this slice: assigning roles (slice 5). Hub pages under `/hub` are not behind the route guard, the hub permissions decide there.

## Swapping a mock for the real endpoint

1. Backend ships the endpoint on the dev stage.
2. Delete its entry from the matching file in `src/mocks/`.
3. Verify on `dev.hiccgbagada.com`. The zod schema in the service file reports any drift from the contract.
