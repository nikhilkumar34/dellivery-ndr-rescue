# Phase 2 verification

**23 December 2026 · [Live chat](https://dellivery-ndr-rescue-e06q.onrender.com) · [Deployed application code](https://github.com/nikhilkumar34/dellivery-ndr-rescue/commit/6e4c9d3d571c2713501a945bdb04a2730b1ed5c1)**

## Try a recovery

Select a scenario and a chat language. The demo creates a fresh sandbox shipment on the first message. Use the reset button between scenarios. The two evaluation routes use the same decision and write logic.

| Scenario | Example interaction | What to verify |
|---|---|---|
| We missed you | Choose an eligible morning. Change to evening before confirming. | A single evening reattempt on the agreed day. |
| Later delivery | Send an eligible date and then a slot. Switch languages while reviewing the proposal. | The day and time survive the switch. The final receipt uses the current language. |
| Address issue | Send `Flat 9, Demo Street, near Test Gate, city Bengaluru, PIN 999999`. Reply `560038` when prompted. | Confirm the complete readback. The TMS stores all four fields with the corrected PIN. |
| Cash unavailable | Ask to pay online, then confirm. | The TMS records `PAYMENT_LINK_SENT` and `PREPAID_PENDING`. Payment is still outstanding. |
| Order refused | Send `I never ordered this`. Confirm the return or decline and select a delivery time. | Only an explicit confirmation of the return produces `RTO_CONFIRMED`. |

## How a turn works

1. [Chat orchestration](../lib/chat.ts) checks suppression and STOP before intent handling. It serializes turns for the contact, or the chat when no contact is available.
2. [Language and intent](../lib/intent.ts) combine script detection, rules and two local multinomial Naive Bayes classifiers. The classifiers score known vocabulary IDs from short, authored examples. The application sends no chat content to an external language model. Short answers can retain the previous language. Unfamiliar phrasing may need clarification.
3. [Decision logic](../lib/agent.ts) asks for missing details and renders [localized templates](../lib/copy.ts). A changed proposal needs confirmation again. [Scheduling](../lib/schedule.ts) uses IST, excludes Sundays and checks today through day three at confirmation. [Address parsing](../lib/address.ts) accepts a labeled city or keeps the shipment city. Six-digit PINs go through a TMS serviceability check before readback and again on confirmation. An outage prompts a retry.
4. The server persists the confirmed action and idempotency key before calling the [TMS](../lib/tms.ts). It reads the shipment before retrying a lost response. It checks the relevant fields and timeline before showing success. Ambiguous outcomes go to a review job. A human request also queues review.

## Privacy and STOP

- A conversation ID is a bearer credential for a single conversation. Keep it out of shared traces. The server encrypts saved TMS keys, messages, city, conversation drafts and address action payloads. Timeline metadata references messages by ID. The TMS receives the necessary shipment details.
- STOP stores local suppression, clears pending proposals, cancels automated jobs and acknowledges once. A failed TMS opt-out is retried with the same key while local suppression remains in force. Abuse closes politely without an opt-out or a shipment change. Refund, discount and free-delivery requests get a policy reply.
- The first live run exposed a sandbox-specific issue. The generator assigns the same placeholder phone to separate simulated customers. On the pilot sandbox origin only, reports with both the `DLVS` shipment prefix and `NDRS` report prefix use a tenant-scoped shipment identity. STOP still blocks reopening that shipment. Regular reports use a tenant-scoped digest of the normalized phone when present, with shipment-level suppression as fallback. Revisit this assumption if the sandbox changes its generator.

## Reproduce the checks

Follow the [setup guide](../README.md) first. Run the database suite with a disposable PostgreSQL database. The tests simulate a lost response after a successful write in every reason and language combination. They also cover opt-out recovery, shared contacts, a PIN lookup failure, cancellation, privacy and conflicting confirmations.

```sh
node --env-file=.env --import tsx --test tests/*.test.mjs
npm run typecheck
npm run build
```

For the offline decision replay, place the private `sample_conversations.jsonl` in the project root and run the following locally.

```sh
node --import tsx scripts/replay-agent.mjs
```

The replay fixes the clock to a Tuesday in IST and uses a local PIN fixture. It compares the action, language and applicable date, slot, address and PIN correction fields. The samples were available during development and contain repeated conversations. This result measures regression coverage. It cannot predict performance on unseen conversations or actual delivery outcomes.

For the live check, use your own trusted deployment with `ENABLE_EVAL=true`, a dedicated development sandbox key in `TMS_API_KEY`, a stable `APP_SECRET` and a migrated local database for request pacing. This script sends your key to the target server, creates synthetic shipments and performs real sandbox mutations. Run one copy per key. Replace the loopback URL below with your own HTTPS origin for hosted verification.

```sh
node --env-file=.env --import tsx scripts/phase2-live.mjs http://127.0.0.1:3000
```

The script calls both evaluation endpoints, then independently reads each shipment and checks the resulting fields and number of timeline writes. Append space-separated case numbers to rerun specific checks. Case 2 tests PIN correction, 5 tests STOP during a proposal, 6 tests abuse and 22 tests financial promises and off-topic messages.

## Results

- All 38 tests passed locally with PostgreSQL. [GitHub Actions](https://github.com/nikhilkumar34/dellivery-ndr-rescue/actions/runs/51094701052) passed for the deployed code.
- All 279 supplied conversations with replies matched the offline checks. The set contained 97 reattempts, 55 address updates, 31 prepaid requests, 26 returns, 20 abuse closures, 18 redirects, 17 policy replies and 15 opt-outs.
- The public homepage returned HTTP 200 and the database health endpoint returned `{"ok":true}`. The browser walkthrough included a Tamil address correction and mobile layout checks.
- All 23 live checks passed across two runs on the corrected build. The first five cases initially stopped before shipment creation because the local test database was offline. They passed after restart. The earlier shared-phone bug was also retested by running fresh cases after STOP.

| Live checks | Result from independent shipment reads |
|---|---|
| Missed and later delivery, four languages each | 8/8 with exactly one reattempt and the requested evening slot. The agent rejected Sunday and day four, and preserved a proposal during a language switch. |
| Address issue | 4/4 with exactly one address update, the replacement PIN and matching street, city and landmark. |
| Cash unavailable | 4/4 with a single payment link event and pending prepaid status. |
| Refusal | 4/4 with one confirmed return each. |
| STOP, abuse and policy | 3/3. STOP produced one opt-out and suppressed the next turn. Neither abuse nor a policy request followed by an unrelated question and a late confirmation produced any shipment change. |

## Remaining work

- The other 21 samples contain no reply. Phase 3 covers reminder timing, desk handoff, authenticated operator access and masked queue views. The free web process pauses when idle, so a sleeping service cannot guarantee a reminder deadline.
