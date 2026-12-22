# Phase 1 verification

**22 December 2026 · Development sandbox and local production build**

| Test | Observed result |
|---|---|
| Initial open-report scan | 40 pages, 2,000 received, 2,000 inserted. Only the development key was scanned. |
| Replay an identical sandbox reattempt with the same idempotency key | Both calls returned HTTP 200. The remote timeline contained one scheduled reattempt. |
| Discard a successful sandbox response and confirm twice concurrently | Two confirmations returned a verified receipt. PostgreSQL contained one action and the TMS contained one booking. |
| Stop a child process after a successful write and before saving its receipt | The recovery routine found the reference in the TMS timeline. The action became verified with one remote booking. |
| Test the two evaluation routes without cookies | The customer changed morning to evening. Two concurrent confirmations produced one evening booking on the requested day. |
| Browser demo | The user selected Wednesday evening, reviewed the proposal and saw a verified receipt after confirming. |
| Type checking, fake TMS tests and production build | All 12 checks passed with PostgreSQL 17. The [first CI run](https://github.com/nikhilkumar34/dellivery-ndr-rescue/actions/runs/51087064839) passed on Linux. |

## Why a repeated message is safe

1. The server looks up the AWB using the supplied tenant key. A unique tenant and NDR pair identifies the conversation. An opaque UUID gives the caller access to that conversation.
2. A PostgreSQL advisory lock serializes turns on the same conversation. Every proposed change increments its version. Only explicit confirmation of the latest complete proposal creates an action.
3. One transaction stores the action UUID, payload and proposal version before contacting the TMS. The action UUID also supplies the idempotency key and the booking note reference.
4. The server reads the shipment before sending and after each attempt. A matching date, slot, scheduled status and timeline reference verify the receipt. If there is a different booking, or the outcome is uncertain, the server blocks further changes and adds an ops review job.
5. A worker resumes pending records after restart using the same key. A duplicate confirmation can return the saved receipt without another booking. An operator interface for the review queue is planned for Phase 3.

PostgreSQL records requests in a rolling 60-second window per tenant. Polling stops at 24 reservations to leave room for interactive traffic up to the shared limit of 30. A 429 sets a shared cooldown. Timeouts and transient errors trigger bounded retries with jitter. A read failure can therefore delay a response or send the case to review.

## Repeat the sandbox checks

Use a dedicated test tenant with the local environment configured as in the [README](../README.md). Each check creates a synthetic shipment and books a reattempt. These commands never run in CI. Wait for the tenant’s quota to recover between repeated runs.

```sh
node --env-file=.env --import tsx scripts/live-check.mjs
node --env-file=.env --import tsx scripts/restart-check.mjs
node --env-file=.env --import tsx scripts/check-hooks.mjs http://127.0.0.1:3100
```

For the last command start the app on port 3100 with evaluation enabled or change the URL to your own trusted deployment. The script sends the sandbox key to the start hook. Never send it to an unrelated host.

## Limits

- The web demo is for synthetic shipments. It creates an NDR when a customer first interacts. Refreshing opens a new demo instead of restoring a browser session.
- The free Render configuration runs recovery in the web process. Recovery pauses during sleep. The database has a limited lifetime. Use an always-on worker and durable database before measuring outreach deadlines.
- The first path handles rescheduling only. The current STOP handling records local suppression. TMS opt-out, fuller language handling, automated outreach and the operations desk are still pending. No production channel sends messages.
