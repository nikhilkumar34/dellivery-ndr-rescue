# Phase 3 · Operations desk

**23 December 2026** · [Customer chat](https://dellivery-ndr-rescue-e06q.onrender.com) · [Operations desk](https://dellivery-ndr-rescue-e06q.onrender.com/ops) · [Deployed code](https://github.com/nikhilkumar34/dellivery-ndr-rescue/commit/b0f5ba95cc6964d47718db7bb1cb1832eee37355)

## Walkthrough

1. Start a fresh synthetic shipment with **Start without replying**. Note its six-character chat code. Leave the customer tab open.
2. Sign in to the desk in a second tab. Search by chat code or AWB. Use **Filters** for language, reason, owner, brand or late outreach. The list masks AWBs. An authenticated operator can open a case to inspect the full shipment reference, messages, pending work and timeline.
3. Choose **Take over** and send a reply. Answer from the customer tab. The customer's reply should appear on the desk without an automated response. **Release** returns control to the assistant and clears any proposed change.
4. To reschedule as an operator, take over and select **Propose change**. Enter an eligible ISO date and time of day, for example the next non-Sunday date followed by `evening`. The customer receives a localized readback. Confirm in the customer tab and choose **Complete confirmed change** on the desk.
5. Check the verified event in the timeline. Try **STOP** on another shipment. The confirmation, outreach jobs and operator control should disappear. A second operator cannot send on an assigned or stopped case.

## Access and scope

Run `node scripts/setup-desk.mjs` after creating a local `.env`. It creates two random pilot codes, one per operator. Copy just the code after the desk label from the ignored local file `pilot-private/ops-access.txt`. Only the comma-separated SHA-256 hashes belong in the server's `OPS_KEY_HASHES` setting. A new clone creates different credentials. Keep the codes private and share access with a reviewer through a private channel if needed.

A successful login sets an eight-hour HttpOnly, same-site cookie. HTTPS adds Secure. The database stores a digest of the session token and checks expiration and the configured key hash. Signing out revokes the session. Ownership is tied to the desk identity across sessions. Release a case before transferring it. These two shared pilot identities would need replacement with individual organizational accounts for rollout.

The desk shows the dedicated demo tenant. The customer view uses an opaque conversation ID for access to a single demo chat. Treat its URL fragment as private. Keys supplied to the evaluation hooks never select the tenant for polling or desk access.

## Worker behavior

| Work | Trigger and safeguards |
|---|---|
| Polling | `POLL_DEMO=true` enables one scan per five-minute interval while running. The worker follows open-report pages and reserves TMS capacity for interactive work. It records scan start, pages, last success and failure. |
| Outreach | A separate cycle checks for unprocessed reports every 15 seconds. The first poll defines a fixed cutoff 30 minutes before startup. Older uncontacted reports form the seed backlog. Newer items remain eligible across restarts. Repeated scans deduplicate by tenant and NDR. |
| Silence | Two durable jobs are scheduled at first outreach. `REMINDER_AFTER_MINUTES` defaults to 30 and `HANDOFF_AFTER_MINUTES` defaults to 60. The worker checks ownership, customer activity, state and suppression under lock. When both deadlines pass during sleep, [Phase 6](phase-6.md) checks the shipment, catches up an eligible text reminder once and preserves the reply window. Stale voice calls are canceled. |
| Takeover | A claim locks the conversation row and cancels automation. A delayed PIN lookup rechecks ownership and version before sending a bot message. Customer approval is bound to the current proposal. A new message or release invalidates it. |
| Writes | The desk reuses chat validation, the existing idempotency key and remote verification. Pending mutations stay locked. Operators can claim uncertain cases, check the TMS receipt and conditionally retry the original change using the same key. |

Render runs recovery, timers and polling in the free web process. During sleep there is no running clock loop. Overdue work is checked after wake-up. An always-on worker is needed for a firm response deadline. The standalone command is `npm run worker` with the same environment and database and `RECOVER_IN_WEB=false` in the web process.

## Reading the numbers

The board refreshes about every 4.5 seconds. The customer view checks for desk messages every three seconds. Queue filters apply to the metrics before pagination. Date bounds apply to failed attempts in IST. The poll monitor covers the entire demo tenant.

- **Contacted** counts first outreach per NDR. Replies count separately. The on-time count uses a 30-minute window from the failed attempt. The default live cohort excludes historical backlog.
- **Resolved** counts verified reattempts, address changes, prepaid link requests and returns. **Rescued** divides the first three by contacted shipments. It is provisional until the courier provides delivery outcomes.
- **Median resolution** runs from failed attempt to verified action. Review unresolved volume and oldest unresolved age alongside it. The desk also counts handoffs, opt-outs, abuse closures and uncertain writes.
- Real-world success needs matured return rates and completed reattempt delivery rates, compared across similar brands and attempt numbers. The sandbox cannot establish this impact.

## Verification

| Check | Evidence |
|---|---|
| Continuous integration | [All 45 tests and the production build passed](https://github.com/nikhilkumar34/dellivery-ndr-rescue/actions/runs/51373434928). Cases include concurrent reminders, takeover during a delayed lookup, two operators racing for a case, STOP during a send, stale consent, tenant isolation and session revocation. |
| Metrics fixture | Four contacted, three resolved, two provisionally rescued, 50% rescued and a 40-minute median. |
| Hosted scan | Render completed 41 pages at 21:23 IST, with 2,000 reports in the historical backlog and no eligible unprocessed cases. Five demo cases were contacted, four were verified rescues and one opted out. These are test counts. |
| Private sample replay | All 21 no-reply samples produced one localized reminder and one review job with zero shipment mutations. Simulated checks at minutes 29, 30, 31, 59, 60 and 90 used an isolated schema. |
| Separate sandbox run | A local poll of 41 pages discovered a newly generated Hindi report and opened the chat. With accelerated local deadlines the actual worker produced two messages including the greeting, then moved the case into review without a third message. |
| Hosted walkthrough | Verified anonymous rejection, two operator logins, exclusive claim, customer receipt of a human reply, release, takeover again, one customer-approved evening booking, corrected PIN, verified address timeline, filtered rescue metric, STOP and logout. |
| Browser | Checked the sign-in screen, queue, filters, conversation, timeline and logout on a local production build, including the narrow layout at 375 pixels. |

Run the private no-reply checks in PowerShell from a checkout with the supplied sample file and a migrated disposable database.

```powershell
$env:REPLAY_SILENT='true'
node --env-file=.env --import tsx --test tests/phase3.test.mjs
Remove-Item Env:REPLAY_SILENT
```

For the end-to-end checks use only your own trusted server with matching desk codes. The first command reads the monitor. The second creates and changes three synthetic sandbox shipments.

```sh
node --import tsx scripts/phase3-live.mjs http://127.0.0.1:3000 --monitor
node --import tsx scripts/phase3-live.mjs http://127.0.0.1:3000
```
