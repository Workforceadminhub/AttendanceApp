# Worker Self-Service API Contract (slice 1)

For the WorkersHub backend. The frontend is already built against this contract with mocks, and can be tried at `dev.hiccgbagada.com` (button "Mock data", bottom right).

- Source of truth: the zod schemas in `src/services/workerSelf.js`. Every response is parsed against them, so any drift fails loudly in the browser console as `[contract] ...`.
- Reference behaviour: `src/mocks/workerSelfService.js`.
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
```

- `reason` must be one of the reasons from the existing `GET /api/hub/attendance/options`. No free text.
- `Online` carries no reason.
- `Present` is not accepted yet. It arrives in slice 2 with a location result.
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

Errors: `ACCOUNT_SUSPENDED`, `ALREADY_MARKED`, `SESSION_NOT_OPEN`, `SESSION_CLOSED`, `REASON_REQUIRED`.

## Existing endpoints a worker token must be able to call

- `GET /api/hub/attendance/options` - the reason list.
- `POST /api/hub/auth/signin` - must return `permissionLevel: "WORKER"` for a worker-only account, with the same `user` shape as endpoint 2. The frontend then routes to `/me`.

## Going live per endpoint

1. Ship the endpoint on the dev stage.
2. Frontend deletes its route from `src/mocks/workerSelfService.js`.
3. Verify on `dev.hiccgbagada.com`.

## Coming in later slices

- Slice 2: `Present` with `location: { passed, distanceMeters }` (no coordinates stored), geofence config.
- Slice 3: invite, resend and bulk invite, account status on the directory.
- Slice 4: multiple roles per account in the sign-in response.
