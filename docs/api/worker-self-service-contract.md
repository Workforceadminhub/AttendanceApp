# Worker Self-Service API Contract (slices 1 to 5)

For the WorkersHub backend. The frontend is already built against this contract with mocks, and can be tried at `dev.hiccgbagada.com` (button "Mock data", bottom right).

- Source of truth: the zod schemas in `src/services/workerSelf.js`, `src/services/workerAccounts.js` and `src/services/workspaces.js`. Every response is parsed against them, so any drift fails loudly in the browser console as `[contract] ...`.
- Reference behaviour: `src/mocks/workerSelfService.js`, `src/mocks/workerAccounts.js` and `src/mocks/workspaces.js`.
- Decisions behind this: `docs/plans/2026-12-01-worker-self-service.md`.

## Conventions

| Item | Rule |
|------|------|
| Base path | `/api/hub` |
| Success body | `{ "success": true, "data": { ... } }` |
| Error body | `{ "message": "Readable text", "code": "MACHINE_CODE" }` with the HTTP status below |
| Auth | `Authorization: Bearer <accessToken>`, same as the existing hub endpoints |
| Dates | `date` is `YYYY-MM-DD` (the Sunday, Lagos calendar date). Timestamps are ISO 8601 with an offset or `Z` |
| Nulls | Send `null`, do not omit the key |
| CORS | Dev stage must allow `https://dev.hiccgbagada.com` |

The frontend switches on `code`, never on `message`. `message` is shown to the worker only as a fallback.

## Shared shapes

```jsonc
// AttendanceRecord
{
  "id": "att_01J...",
  "sessionId": "ses_2026-12-06",
  "date": "2026-12-06",
  "status": "Present",          // "Present" | "Absent" | "Online"
  "reason": null,               // string when Absent, otherwise null
  "source": "self",             // "self" | "hod" | "admin" (who marked it)
  "markedAt": "2026-12-06T09:12:00+01:00"
}

// AttendanceSession
{
  "id": "ses_2026-12-06",
  "date": "2026-12-06",
  "opensAt": "2026-12-06T07:00:00+01:00",
  "closesAt": "2026-12-06T14:00:00+01:00",
  "state": "open",              // "not_open" | "open" | "closed", computed by the server
  "myRecord": null              // AttendanceRecord for the signed-in worker, or null
}
```

```jsonc
// WorkerAccount
{
  "workerId": "1042",                         // the existing worker id, as a string
  "status": "invited",                        // "not_invited" | "invited" | "expired" | "active" | "suspended"
  "invitedAt": "2026-12-01T09:00:00Z",        // last invite sent, or null
  "inviteExpiresAt": "2026-12-04T09:00:00Z",  // null unless invited or expired
  "activatedAt": null                         // when the password was set, or null
}
```

`status` is computed by the server: `expired` means the last invite is past `inviteExpiresAt` and the account was never activated. The frontend never compares dates itself.

`state` must come from the server clock, including any admin override. The frontend never compares `opensAt` and `closesAt` with the device clock.

## Error codes

| Code | Status | Meaning |
|------|--------|---------|
| `INVITE_INVALID` | 404 | Token does not exist |
| `INVITE_EXPIRED` | 410 | Token is past `expiresAt` |
| `INVITE_USED` | 409 | Account already activated with this token |
| `ACCOUNT_SUSPENDED` | 403 | Worker is suspended. Returned by every endpoint here |
| `ALREADY_MARKED` | 409 | A record already exists for this worker and session. Body also carries `record` |
| `SESSION_NOT_OPEN` | 409 | Session has not opened, or there is no session |
| `SESSION_CLOSED` | 409 | Session has closed |
| `REASON_REQUIRED` | 422 | `Absent` sent without a reason, or with a reason not in the list |
| `LOCATION_REQUIRED` | 422 | `Present` sent without a valid `location` |
| `LOCATION_ACCURACY_LOW` | 422 | Reading is less precise than the allowed limit. Body also carries `accuracyMeters` and `requiredAccuracyMeters` |
| `OUTSIDE_GEOFENCE` | 422 | Reading is outside the circle. Body also carries `distanceMeters` (from the centre, rounded) |
| `INVITE_NOT_ALLOWED` | 403 | The caller's role may not send invitations at all |
| `WORKSPACE_NOT_FOUND` | 404 | The workspace is not one of the caller's |
| `PROFILE_LOCKED` | 409 | The profile was changed less than three months ago. Body also carries `lockedUntil` |
| `CONTENT_NOT_ALLOWED` | 403 | Adding or deleting a sermon or announcement without being a Super Admin |
| `CONTENT_NOT_FOUND` | 404 | No such sermon or announcement |
| `SETTINGS_NOT_ALLOWED` | 403 | Attendance settings or session control without being a Super Admin |
| `SESSION_NOT_FOUND` | 404 | There is no session to open or close |
| `CORRECTION_NOT_ALLOWED` | 403 | The caller's role or scope may not correct this record |
| `NOTE_REQUIRED` | 422 | A correction sent without a note |
| `ROLES_NOT_ALLOWED` | 403 | Reading for change or changing roles without being a Super Admin |
| `ROLE_LIMIT` | 422 | More than two leadership roles |
| `ROLE_SCOPE_INVALID` | 422 | Unknown department or team, or a scope the role does not take |
| `NO_ACCOUNT` | 409 | The worker has not activated an account, so cannot hold a role |

## Endpoints

### 1. `GET /api/hub/activation/:token` (public)

Checks an invitation link before showing the password form. Opening the link is the email verification.

Response `data`:

```json
{
  "worker": {
    "firstname": "Adaeze",
    "lastname": "Okafor",
    "email": "a*****@example.com",
    "department": "Media"
  },
  "expiresAt": "2026-12-04T09:00:00Z"
}
```

Mask the email. This endpoint is public, so return nothing else about the worker.

Errors: `INVITE_INVALID`, `INVITE_EXPIRED`, `INVITE_USED`, `ACCOUNT_SUSPENDED`.

### 2. `POST /api/hub/activation/:token` (public)

Sets the password, activates the account, and signs the worker in.

Request:

```json
{ "password": "..." }
```

Password rules are the existing hub rules (the same ones `/auth/reset-password` enforces). On a rule failure return 422 with a `message`.

Response `data`:

```jsonc
{
  "accessToken": "...",
  "permissionLevel": "WORKER",
  "user": {
    "id": "usr_...",
    "workerId": "wrk_...",      // the existing internal worker ID
    "firstname": "Adaeze",
    "lastname": "Okafor",
    "email": "adaeze.okafor@example.com",
    "department": "Media"
    // extra fields are allowed and ignored
  }
}
```

The token is single use. A second call returns `INVITE_USED`.

Errors: as endpoint 1.

### 3. `GET /api/hub/me/attendance/session`

The session the worker should see now: the current Sunday's session, or the next one if it has not opened.

Response `data`:

```json
{ "session": { "...AttendanceSession" } }
```

`{ "session": null }` when there is none.

Errors: `ACCOUNT_SUSPENDED`.

### 4. `GET /api/hub/me/attendance?year=2026`

The signed-in worker's records for a calendar year, newest first.

Response `data`:

```json
{
  "year": 2026,
  "summary": { "marked": 44, "present": 32, "absent": 5, "online": 7 },
  "records": [ { "...AttendanceRecord" } ]
}
```

- `marked` equals `records.length` and equals `present + absent + online`.
- Unmarked Sundays are simply missing. Never auto-mark Absent.
- Include records marked by an HOD or admin (`source` says who).

Errors: `ACCOUNT_SUSPENDED`.

### 5. `POST /api/hub/me/attendance`

The worker marks their own attendance for the open session.

Request:

```jsonc
// Absent
{ "sessionId": "ses_2026-12-06", "status": "Absent", "reason": "Work", "clientRequestId": "01JE..." }

// Online
{ "sessionId": "ses_2026-12-06", "status": "Online", "clientRequestId": "01JE..." }

// Present
{
  "sessionId": "ses_2026-12-06",
  "status": "Present",
  "location": {
    "latitude": 6.5531,
    "longitude": 3.3884,
    "accuracyMeters": 12,                     // the device's own 68% confidence radius
    "capturedAt": "2026-12-06T08:01:22.000Z"  // when the device took the reading
  },
  "clientRequestId": "01JE..."
}
```

- `reason` must be one of the reasons from the existing `GET /api/hub/attendance/options`. No free text.
- `Online` carries no reason.
- `Present` requires `location`. See "Present and the geofence" below.
- The worker is taken from the token, never from the body.

Response `data`:

```json
{ "record": { "...AttendanceRecord", "source": "self" } }
```

Rules:

1. **Idempotency.** `clientRequestId` is a ULID created once per attempt and resent unchanged on retry. If a request with the same `clientRequestId` already succeeded, return the same 200 and record again, not `ALREADY_MARKED`. This is what makes a retry after a dropped connection safe.
2. **One record per worker per session.** A different `clientRequestId` when a record exists (their own, or one an HOD or admin made) returns `ALREADY_MARKED` with the existing record:

   ```json
   { "message": "...", "code": "ALREADY_MARKED", "record": { "...AttendanceRecord" } }
   ```

3. **Locked after submit.** Workers cannot change a record. Corrections are HOD and above, through the existing admin flows.
4. **Open sessions only.** Check `state` on the server at write time: `SESSION_NOT_OPEN` or `SESSION_CLOSED`. Marking after close is Super Admin only and is not this endpoint.

Errors: `ACCOUNT_SUSPENDED`, `ALREADY_MARKED`, `SESSION_NOT_OPEN`, `SESSION_CLOSED`, `REASON_REQUIRED`, `LOCATION_REQUIRED`, `LOCATION_ACCURACY_LOW`, `OUTSIDE_GEOFENCE`.

#### Present and the geofence

The server decides. The frontend sends one fresh reading and shows whatever the server answers. It never computes pass or fail itself, so the centre, radius and accuracy limit live only in backend settings.

Check in this order, after the session and duplicate checks:

1. No `location`, or values out of range: `LOCATION_REQUIRED`.
2. `accuracyMeters` greater than the limit: `LOCATION_ACCURACY_LOW`. There is no fallback, the worker retries.
3. Distance from the centre greater than the radius: `OUTSIDE_GEOFENCE` with `distanceMeters`. The worker sees "You are about 1.2 km from church".
4. Otherwise save the record.

```json
{ "message": "You are not at church.", "code": "OUTSIDE_GEOFENCE", "distanceMeters": 1220 }
```

Rules:

- **Do not store coordinates.** Use `latitude` and `longitude` to compute the distance, then keep only pass or fail and the distance on the record. Keep them out of logs too.
- **One circle, Gbagada only.** Centre, radius and accuracy limit are settings (the screen for them is slice 5). Radius and limit values are still open with the PM.
- **Suspected fake location is flagged, not blocked.** For example a stale `capturedAt`, an `accuracyMeters` of exactly 0, or an impossible jump from the last reading. Save the record and set a review flag for admins. The worker is not told.
- **A rejected attempt saves nothing.** The worker may then retry, or mark Online or Absent instead, with a new `clientRequestId`.
- **Only self-marking is checked.** An HOD marking other workers Present through the existing admin flow has no location check. An HOD marking themselves here is checked like anyone else.
- A failed geofence or accuracy check is not a success, so the same `clientRequestId` may be sent again on retry and must be evaluated afresh.

The record returned to the worker is unchanged (no location fields). Admin views get the result and the review flag in slice 5.

The page needs the `Permissions-Policy: geolocation=(self)` header, which the frontend already sends.

### 6. `POST /api/hub/worker-accounts/lookup`

Account status for the workers on a directory page. The existing worker list endpoints are unchanged.

Request (1 to 200 ids, the frontend sends larger lists in chunks):

```json
{ "workerIds": ["1042", "1043"] }
```

Response `data`:

```json
{ "accounts": [ { "...WorkerAccount" } ] }
```

- Return one account for every requested worker the caller may see. A worker who was never invited is `not_invited` with the three dates `null`.
- Leave out workers outside the caller's scope or that do not exist. The frontend shows a hyphen for them.
- POST is used only so the id list travels in the body. It changes nothing.

### 7. `POST /api/hub/worker-accounts/invite`

Sends account invitations. One endpoint covers Invite, Resend and bulk invite: the frontend sends one id or many.

Request (1 to 200 ids):

```json
{ "workerIds": ["1042", "1043", "1044"] }
```

Response `data`, one result per requested id, in the same order:

```jsonc
{
  "results": [
    { "workerId": "1042", "outcome": "sent", "reason": null, "account": { "...WorkerAccount", "status": "invited" } },
    { "workerId": "1043", "outcome": "skipped", "reason": "NO_EMAIL", "account": { "...WorkerAccount" } },
    { "workerId": "1044", "outcome": "skipped", "reason": "NOT_FOUND", "account": null }
  ]
}
```

| `reason` | When |
|----------|------|
| `NO_EMAIL` | The worker has no email address. They cannot be invited until one is added |
| `ALREADY_ACTIVE` | The account is already activated |
| `SUSPENDED` | The account is suspended |
| `NOT_ALLOWED` | The worker is outside the caller's scope. `account` is `null` |
| `NOT_FOUND` | No such worker. `account` is `null` |

Rules:

1. **Partial success is a 200.** A skipped worker never fails the request. Only a caller who may not invite anyone gets `INVITE_NOT_ALLOWED`.
2. **Resend is the same call.** Inviting an `invited` or `expired` worker issues a new token, resets `invitedAt` and `inviteExpiresAt`, and makes the old link answer `INVITE_INVALID`.
3. **Who may invite: HOD and above, within their own scope.** This is the frontend's assumption (the expired-link screen tells workers to ask their Head of Department) and is still to be confirmed by the PM. The server enforces it, the frontend only hides the button.
4. **The email carries the link** `https://<host>/activate/<token>`. Opening it is the email verification (endpoint 1).
5. **Expiry.** The mocks use 72 hours. The real value is the backend's setting, the frontend reads only `status` and `inviteExpiresAt`.
6. `account` is the state after the call, so the frontend can update the row without another lookup.

Errors: `INVITE_NOT_ALLOWED`.

### 8. `GET /api/hub/session/workspaces`

The roles the signed-in account can act in. Every linked account has a Worker workspace, plus up to two leadership roles.

```json
{
  "success": true,
  "data": {
    "activeId": "ws_2",
    "workspaces": [
      { "id": "ws_1", "permissionLevel": "WORKER", "scope": "Media" },
      { "id": "ws_2", "permissionLevel": "HOD", "scope": "Media" },
      { "id": "ws_3", "permissionLevel": "TEAM_ADMIN", "scope": "Programs" }
    ]
  }
}
```

- `permissionLevel`: `WORKER`, `HOD`, `ASSISTANT_HOD`, `SUB_TEAM_ADMIN`, `TEAM_ADMIN`, `WORKFORCE_ADMIN`, `CHURCH_ADMIN` or `SUPER_ADMIN`.
- `scope`: the department or team the role covers, `null` for campus-wide roles. It is display text only ("HOD, Media").
- `activeId`: the workspace the caller's token belongs to.
- One to three workspaces. An account with one workspace gets a list of one, and the frontend shows no switcher.
- `id` is opaque and stable for the account.

### 9. `POST /api/hub/session/workspace`

Switch workspace. Request: `{ "workspaceId": "ws_1" }`.

Response: the same shape as a sign-in, for the chosen workspace.

```json
{
  "success": true,
  "data": {
    "accessToken": "...",
    "permissionLevel": "WORKER",
    "user": { "workerId": "w_1", "firstname": "Adaeze", "lastname": "Okafor", "department": "Media" }
  }
}
```

Rules:

1. **A token is scoped to one workspace**, exactly as a sign-in is today. Every existing endpoint keeps reading one role from the token, so nothing else changes.
2. **`user` has the shape that role's sign-in returns today**: the worker shape of endpoint 2 for `WORKER`, the current admin shape (with `route`, `department`, `team`) for a leadership role.
3. **The server remembers the last workspace used.** The next `POST /api/hub/auth/signin` returns that workspace's token, `permissionLevel` and `user`. A first sign-in on a linked account returns the highest leadership role.
4. The old token should stop working once the switch succeeds. The frontend discards it and clears everything it cached.

Errors: `WORKSPACE_NOT_FOUND`, `ACCOUNT_SUSPENDED` (switching to the Worker workspace of a suspended worker).

### 10. `GET /api/hub/me/profile` and `PATCH /api/hub/me/profile`

The signed-in worker's own record.

```json
{
  "success": true,
  "data": {
    "firstname": "Adaeze",
    "lastname": "Okafor",
    "email": "adaeze.okafor@example.com",
    "department": "Media",
    "team": "Technical",
    "birthdate": "14 March",
    "phonenumber": "0803 555 0142",
    "address": "12 Adeola Close, Gbagada, Lagos",
    "lockedUntil": null
  }
}
```

`PATCH` request: `{ "phonenumber": "0801 234 5678", "address": "1 New Street" }`. Response: the full profile.

Rules:

1. **A worker changes only `phonenumber` and `address`.** Name, email, department, team and birthday stay with the admins. This is the frontend's assumption, to confirm with the PM. The server ignores or rejects any other field.
2. **Three-month lock.** A successful `PATCH` sets `lockedUntil` to three months later. Until then `PATCH` answers `PROFILE_LOCKED` with `lockedUntil` in the body. `lockedUntil` is `null` or in the past when the worker may edit. An edit by an admin does not start or clear the lock.
3. `birthdate` is display text, in the format the worker record already uses.

Errors: `PROFILE_LOCKED`, `ACCOUNT_SUSPENDED`.

### 11. `GET /api/hub/me/department`

The worker's own department, names only. No contact details, no attendance.

```json
{ "success": true, "data": { "department": "Media", "members": [{ "firstname": "Tunde", "lastname": "Bakare" }] } }
```

### 12. Sermons: `GET /api/hub/sermons`, `POST /api/hub/sermons`, `DELETE /api/hub/sermons/:id`

Any signed-in user reads. Only a Super Admin adds or deletes.

```json
{
  "success": true,
  "data": {
    "sermons": [
      { "id": "ser_3", "title": "Built to last", "youtubeUrl": "https://www.youtube.com/watch?v=...", "preacher": "Pastor Bolaji Idowu", "date": "2026-11-29" }
    ]
  }
}
```

- Newest `date` first. `preacher` may be `null`.
- `POST` request: `{ title, youtubeUrl, preacher, date }`. `youtubeUrl` must be an `https` link on `youtube.com` or `youtu.be`. Response: `{ "sermon": { ... } }`.
- `DELETE` answers `{ "success": true }`.

Errors: `CONTENT_NOT_ALLOWED`, `CONTENT_NOT_FOUND`.

### 13. Announcements: `GET /api/hub/announcements`, `POST /api/hub/announcements`, `DELETE /api/hub/announcements/:id`

Same rules as sermons. They show on the worker's home page.

```json
{
  "success": true,
  "data": {
    "announcements": [
      { "id": "ann_2", "title": "Workers meeting this Saturday", "body": "All workers meet at 9:00 AM.", "publishedAt": "2026-11-30T09:00:00+01:00" }
    ]
  }
}
```

- Newest `publishedAt` first. `body` is plain text, line breaks kept, up to 2000 characters.
- `POST` request: `{ title, body }`. The server sets `publishedAt`. Response: `{ "announcement": { ... } }`.

Errors: `CONTENT_NOT_ALLOWED`, `CONTENT_NOT_FOUND`.

### 14. `GET /api/hub/attendance/settings` and `PUT /api/hub/attendance/settings` (Super Admin)

The geofence and the Sunday hours that endpoints 3 and 5 use.

```json
{
  "success": true,
  "data": {
    "geofence": { "latitude": 6.5531, "longitude": 3.3884, "radiusMeters": 150, "maxAccuracyMeters": 100 },
    "schedule": { "opensAt": "07:00", "closesAt": "14:00" }
  }
}
```

- `radiusMeters`: whole number, 20 to 2000. `maxAccuracyMeters`: whole number, 10 to 500.
- `schedule`: Sunday hours in Africa/Lagos, 24-hour `HH:mm`, `closesAt` after `opensAt`. A change applies from the next session that has not opened yet, and to the current one if it has no manual override.
- `PUT` sends the whole object and gets it back.

Errors: `SETTINGS_NOT_ALLOWED`.

### 15. `GET /api/hub/attendance/session` and `POST /api/hub/attendance/session/override` (Super Admin)

The current session and a manual open or close.

```json
{
  "success": true,
  "data": {
    "session": { "id": "ses_2026-12-06", "date": "2026-12-06", "opensAt": "...", "closesAt": "...", "state": "closed" },
    "override": "closed"
  }
}
```

- `session` is the shape of endpoint 3 without `myRecord`, or `null` when there is none.
- `override`: `"open"`, `"closed"`, or `null` when the schedule decides.
- `POST` request: `{ "state": "open" }`, `{ "state": "closed" }`, or `{ "state": null }` to go back to the schedule. Response: the same shape as the `GET`.
- An override lasts for that session only. While it is in force, `session.state` everywhere (endpoint 3 included) is the overridden state.

Errors: `SETTINGS_NOT_ALLOWED`, `SESSION_NOT_FOUND`.

### 16. `POST /api/hub/attendance/records/lookup`

How each record on an attendance page was made. Request: `{ "date": "2026-12-06", "workerIds": ["101", "102"] }` (up to 500 ids).

```json
{
  "success": true,
  "data": {
    "records": [
      {
        "workerId": "101",
        "source": "self",
        "markedAt": "2026-12-06T09:12:00+01:00",
        "location": { "result": "pass", "distanceMeters": 42 },
        "flaggedForReview": false,
        "correction": { "by": "Ada Admin", "at": "2026-12-06T11:00:00+01:00", "note": "Left before service", "from": "Present", "to": "Absent" }
      }
    ]
  }
}
```

- Workers with no record for that date, or outside the caller's scope, are left out.
- `location` is set only for a self-marked Present: the result and the distance from the centre. Coordinates are never returned.
- `flaggedForReview`: the server suspects a faked location. The rule is the backend's.
- `correction`: the latest correction, or `null`.
- The current status and reason stay in the existing attendance list, which does not change.

### 17. `POST /api/hub/attendance/corrections`

Change a record that already exists. Request:

```json
{ "workerId": "101", "date": "2026-12-06", "status": "Absent", "reason": "Travelled", "note": "Left before service" }
```

Response: `{ "record": { ... } }` in the shape of endpoint 16.

Rules:

1. `note` is required, up to 300 characters. `reason` is required for `Absent` and `null` otherwise.
2. **While the session is open: HOD and above, within their own scope. After it closes: Super Admin only.** Others get `SESSION_CLOSED`.
3. A correction keeps the record's original `source` and `markedAt`, and writes who, when, the note and the old and new status to the audit trail.
4. The existing attendance list must return the corrected status and reason afterwards. The frontend reloads it.

Errors: `CORRECTION_NOT_ALLOWED`, `SESSION_CLOSED`, `NOTE_REQUIRED`, `REASON_REQUIRED`.

### 18. `GET /api/hub/workers/:id/roles` and `PUT /api/hub/workers/:id/roles` (Super Admin)

The leadership roles a worker holds on top of being a worker.

```json
{ "success": true, "data": { "workerId": "101", "roles": [{ "permissionLevel": "HOD", "scope": "Media" }] } }
```

- `PUT` request: `{ "roles": [...] }`, the whole list. An empty list makes them a worker only.
- Two roles at most (`ROLE_LIMIT`).
- `scope` names a department for `HOD` and `ASSISTANT_HOD`, a team for `SUB_TEAM_ADMIN` and `TEAM_ADMIN`, and is `null` for `CHURCH_ADMIN` and `SUPER_ADMIN` (`ROLE_SCOPE_INVALID`).
- The worker must have an active account (`NO_ACCOUNT`).
- These roles are what endpoint 8 lists as workspaces. A removed role's tokens stop working.

Errors: `ROLES_NOT_ALLOWED`, `ROLE_LIMIT`, `ROLE_SCOPE_INVALID`, `NO_ACCOUNT`.

## Existing endpoints a worker token must be able to call

- `GET /api/hub/attendance/options` - the reason list.
- `GET /api/hub/rbac/me` and `GET /api/departments` - the app loads both for every signed-in user. For a worker, `rbac/me` should hide every navigation item. The mocks answer both for the mock worker only.
- `POST /api/hub/auth/signin` - must return `permissionLevel: "WORKER"` for a worker-only account, with the same `user` shape as endpoint 2. The frontend then routes to `/me`.

## Going live per endpoint

1. Ship the endpoint on the dev stage.
2. Frontend deletes its route from the matching file in `src/mocks/`.
3. Verify on `dev.hiccgbagada.com`.
