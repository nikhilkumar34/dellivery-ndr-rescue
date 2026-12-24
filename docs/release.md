# Phase 5 release guide

[Live chat](https://dellivery-ndr-rescue-e06q.onrender.com) · [Operations desk](https://dellivery-ndr-rescue-e06q.onrender.com/ops) · [Health](https://dellivery-ndr-rescue-e06q.onrender.com/api/health) · [Public source](https://github.com/nikhilkumar34/dellivery-ndr-rescue) · [Walkthrough](walkthrough.md)

**Release update · 24 December 2026.** The [voice reminder](voice.md) extends the [23 December baseline](https://github.com/nikhilkumar34/dellivery-ndr-rescue/commit/06f59f20bdf8c3a84f2d7139588096c77070bccf). The new migration adds one table and a partial index. Manual deployment is intentional. The actual Sunday check and the presenter's timed rehearsals remain open.

## Reviewer access

- Open the chat without an account. Use only fictional details. Each new scenario provisions a synthetic shipment. Allow time for the free service to wake up.
- For a live takeover, use the separately supplied desk code. The owner keeps the original codes in the ignored `pilot-private/ops-access.txt`. Share one through a private reviewer channel if required. Never include it in public submission text. New clones generate independent codes for local testing.
- Automated evaluators use their own sandbox AWB and key with the [two POST contracts](../README.md#evaluation-api). The conversation ID grants access to that chat. Demo operators cannot browse evaluation tenants.
- See the [clean setup](../README.md#initialize-a-development-database) and [latest CI runs](https://github.com/nikhilkumar34/dellivery-ndr-rescue/actions). Public tests work without pilot records. Export a disposable local `DATABASE_URL` or use the documented Node command with `.env` to include database tests.

## How a shipment moves through the system

1. [Polling](../lib/poll.ts) imports paginated reports for the demo tenant. New demo conversations and evaluation requests can also start directly by AWB. [TMS access](../lib/tms.ts) reserves requests per tenant in Postgres, allows 30 per minute and limits background scans to 24. Retries respect backoff and cooldowns.
2. [HTTP handlers](../lib/http.ts) select the channel. [Conversation state](../lib/chat.ts) lives in Postgres. [Language and intent](../lib/intent.ts) use local classifiers. [Agent rules](../lib/agent.ts) validate dates, PINs and consent. The user sees the current proposal in their language.
3. A confirmation creates a durable action against the proposal version. The action ID doubles as the TMS idempotency key. Each retry checks shipment state first. Matching fields and a timeline receipt are required for a booking. Uncertain outcomes go to review. STOP suppresses local contact even during a TMS outage.
4. The [worker](../lib/worker.ts) recovers pending actions and checks timers. The [desk](../app/ops/desk.tsx) reads the timeline and [cohort metrics](../lib/board.ts). A claimed case belongs to one operator. Customer agreement still precedes completion.

## Runtime settings

Use [.env.example](../.env.example) locally. The [Render configuration](../render.yaml) describes build, startup and health checks. Keep secrets stable across the web process and worker.

| Setting | Purpose and pilot value |
|---|---|
| `DATABASE_URL` | Dedicated PostgreSQL 17 connection. Migrations run before the app starts. Keep development and hosted databases separate. |
| `APP_SECRET` | Random secret of at least 32 characters for tenant identity and encrypted records. Losing it can make existing records unreadable. |
| `TMS_BASE_URL`, `TMS_API_KEY` | The default URL points to the challenge sandbox. An empty key provisions the demo tenant on demand. Local sandbox tools may require a dedicated development key. |
| `OPS_KEY_HASHES` | Comma-separated hashes from `node scripts/setup-desk.mjs`. Store only the hashes on the server. |
| `ENABLE_EVAL` | Local default false. True on the grading deployment. Disabled hooks return 404. |
| `RECOVER_IN_WEB`, `POLL_DEMO` | Both enabled on the free web service. Use `npm run worker` with in-web recovery disabled for a separate worker. Poll only a dedicated demo tenant. |
| `REMINDER_AFTER_MINUTES`, `HANDOFF_AFTER_MINUTES` | Defaults of 30 and 60 minutes from first contact. One reminder, then desk review. |
| `NODE_VERSION`, `NEXT_TELEMETRY_DISABLED` | Render uses Node 24 with framework telemetry disabled. |

## Evidence log

The baseline checks below ran on 23 December 2026 in IST against `06f59f2`. The independent checkout used `fffa52f`, which adds only documentation and evaluation results to that build. Raw chat transcripts, customer data, session IDs and credentials are excluded.

| When | Check and expected result | Observed |
|---|---|---|
| 22:07–22:08 | Render startup should migrate before serving traffic | Deploy logs recorded no pending migrations and successful completion. Service reached live state. |
| 22:20–22:24 | [Clean setup](../README.md#run-the-setup-checks) should work from a public clone with no pack or credentials | Anonymous clone, npm install via lockfile, four migrations then zero pending, 52/52 tests, typecheck and build passed. Fresh production server returned 200 on chat, desk and health, 404 on disabled eval. Two new desk codes worked against the empty database. |
| 22:22–22:24 | [Hosted desk rehearsal](../scripts/phase3-live.mjs) should enforce ownership and suppression | Anonymous access rejected. Two operators tested claim, reply, release and confirmed evening booking. Corrected PIN produced a verified action and one filtered rescue. STOP blocked operator sends. Logout revoked access. |
| 22:24 and 22:26 | [Cookie-free evaluator rehearsal](../scripts/release-check.mjs) should isolate two tenants and book once | Both runs rejected Sunday. No booking before confirmation. Two confirmations led to one Thursday 24 December evening booking on the second tenant's TMS timeline. The first shipment was unchanged. |
| 22:24–22:26 | [Failure rehearsal](../tests/phase4.test.mjs) should prevent false confirmation | Simulated 503 on each mutation. Three attempts used the same key, zero bookings, one review job. A repeated yes stayed in review. Controlled IST midnight test rejected Sunday and booked Monday once. |
| 22:25 | [Live sandbox with local response loss](../scripts/live-check.mjs) should reconcile a committed booking | One discarded success response, two concurrent confirmations, one verified local action and one remote booking. |
| 22:27 | Public links and worker should be healthy | Chat, desk, health and repository returned HTTP 200. Health returned `ok=true`. Authenticated monitor showed a completed 41-page scan at 22:26, 2,000 historical reports, zero eligible reports waiting and no failed scan. |

At 22:30 the expanded local suite passed **54/54** with PostgreSQL and no skips. It adds the persistent write outage and the exact [Hindi walkthrough](walkthrough.md) with a controlled Sunday clock. The latter rejected today, let the customer change Monday evening to morning and booked once on the fourth turn. Type checking passed.

The [acceptance matrix](test-matrix.md) covers M1–M6. [Phase 4](evaluation.md) records 11 hosted scenarios across the four languages and the separate 300-case replay. Serviceability, native-script replies and opt-in in-browser calls are included. The [brand editor](brands.md) adds versioned settings for new conversations. Telephone dialing requires separate consent and configuration.

## Repeat the checks

Run from the repository root with Node 24 and installed dependencies. The first command needs a disposable local Postgres database. It simulates failures without touching Render.

```sh
node --env-file=.env --import tsx --test --test-name-pattern="TMS write outage|lost response|IST midnight|Sunday Hindi|two tenants" tests/*.test.mjs
```

The commands below use the real challenge sandbox. Run them separately. The first creates two new synthetic tenants and uses only the second for a booking. The second requires matching private operator codes. Omit `--monitor` for a full desk exercise with synthetic writes. The third requires a local database and a development sandbox key.

```sh
node --import tsx scripts/release-check.mjs
node --import tsx scripts/phase3-live.mjs https://dellivery-ndr-rescue-e06q.onrender.com --monitor
node --env-file=.env --import tsx scripts/live-check.mjs
```

### Sunday 27 December, IST

1. Keep the application frozen by noon. If a blocker requires a change, record its commit, rerun CI, deploy explicitly and repeat every affected check.
2. Before the 8 PM target, open each link above signed out and confirm the health JSON. Check the latest CI result and authenticated worker scan. Run the date-guarded command below. It exits before network access on any other date.

```sh
node --import tsx scripts/release-check.mjs --sunday
```

3. Expect `today` to be rejected. Read back Monday 28 December evening for `tomorrow evening`, verify no early booking, confirm twice and require one matching remote booking and an unchanged control. Record IST time, exact deployed revision, outcome and sanitized counts privately. A simulated date test cannot close this item.
4. Withhold submission on duplicate writes, leaked information, cross-tenant access, false success, post-STOP outreach, broken operator control or unreachable hooks. Keep the healthy service and evaluator routes enabled during grading.

## Limits and rollback

Free Render can sleep while idle. Reminders, polling and recovery may run late. The free database currently expires **21 January 2027 at 20:28 IST**. Arrange continuity before that date if grading extends beyond it. Web chat simulates WhatsApp. Session codes, fixed policies and the local classifiers suit a pilot. Real deployment needs individual identities, consent and retention controls, production messaging and final courier outcomes.

1. Stop the demonstration on a blocking regression. Record the affected release and time range without copying customer details. Claim affected cases where possible and involve dispatch for any wrong booking.
2. Compare migrations and required settings with the last verified build. After a future regression, prefer `06f59f2`. If that build itself fails, the [previous tested desk build](https://github.com/nikhilkumar34/dellivery-ndr-rescue/commit/b0f5ba95cc6964d47718db7bb1cb1832eee37355) shares its schema but lacks Phase 4 fixes. Check eligibility in [Render's rollback guide](https://render.com/docs/rollbacks). On the service's Deploys page select the eligible successful build, verify its commit and confirm Rollback. Keep automatic deployments off.
3. Preserve the database and `APP_SECRET`. Rolling back code cannot undo a TMS booking. Review pending actions, compare receipts with confirmed fields and contact dispatch before any correction. Never blindly repeat a write or run a destructive down migration.
4. Verify the live commit, migration logs, health, worker and desk access. Rerun the two-tenant check, takeover, STOP and the failed scenario before resuming. Record the new evidence.
