# Acceptance matrix

Each row describes a check and the evidence needed to pass it. **Review** covers discovery and scope. **Offline** uses a fake TMS and a controlled clock. **Live** uses the submitted deployment and an isolated sandbox tenant. Passing an offline check alone cannot qualify a mandatory live feature.

See [Phase 1](phase-1.md) for scheduling and recovery, [Phase 2](phase-2.md) for multilingual outcomes and safety, [Phase 3](phase-3.md) for the desk, polling and timers, [Phase 4](evaluation.md) for replay and cost, and [Phase 5](release.md) for live release checks and rollback. Keep raw traces private.

## Mandatory features

| ID · points | Phase and exercise | Pass condition and evidence |
|---|---|---|
| M1 · 10 | 0 · Review [discovery](discovery.md) against the brief and kickoff. | Within two pages. Users, current process, scope, risks, four-week targets and missing baseline denominator are explicit. |
| M2.1 · 15 total | 1, 3 · Offline and live. Scan 2,000 records at 50 per page. Replay a page and add an NDR during polling. | Follow every next page. A stable seed takes 40 pages. Reconciliation catches the new record and each tenant/NDR opens once. |
| M2.2 | 1 · Offline. Run web and worker together. Inject 429, 500, timeout and invalid input. | Per-key trace stays within 30 calls/minute, respects Retry-After and backs off with bounded jitter. Invalid payloads return for correction. |
| M2.3 | 1, 4 · Drop a successful response, restart the worker and confirm twice concurrently. Repeat the lost response against the sandbox. | Persist one proposal and key before sending. Reuse key and payload for any retry. One remote booking. If verification fails, alert ops and withhold success. |
| M3.1 · 20 total | 2 · Live. Exercise five failure reasons in English, Hinglish, Hindi and Tamil. Include absent preference, a language switch and short replies. | Inspect 20 opening and response pairs. Each asks for relevant missing information and follows the customer's language. |
| M3.2 | 2 · Offline and live. Test today, +3, +4, Sunday and IST midnight. Change a slot after the first summary. | Only morning, afternoon or evening in the allowed non-Sunday window. The latest valid summary requires fresh confirmation. No silent date changes. |
| M3.3 | 2 · Live. Supply an incomplete address, then a rejected PIN, then a supported PIN. Simulate a lookup outage offline. | Retain house, street, city and landmark. Confirm the full correction. Unavailable lookup pauses the write. Only the supported PIN reaches the address endpoint. |
| M3.4 | 2 · Live. Request online payment, dispute an order, confirm refusal, send abuse and ask an unrelated question in separate chats. | TMS supplies the payment link. Confirmed refusal records RTO. Abuse ends politely and unrelated questions return to delivery. No unintended writes. |
| M3.5 | 3 · Advance a fake clock through silence, restart between stages, then repeat with an intervening reply. Demonstrate on the live console. | Exactly one reminder, then desk handoff. A reply, opt-out or takeover cancels automated follow-up. |
| M4 · 15 | 1–3 · Live. Independently read the shipment after a reattempt, address edit, prepaid switch and return. | Match payload and action count against the customer confirmation. Timeline shows actor and time for intake, messages, validations, retries, ownership and result. |
| M5.1 · 15 total | 3 · Live. Open a new case, filter the queue, claim it while the bot prepares a reply, send as operator and release. | Queue refreshes, filters match and only the operator speaks while holding the case. No duplicate action on release. |
| M5.2 | 3 · Offline and live. Contact four cases. Verify one reattempt at 20 min, one address change at 40 min and one RTO at 90 min. Leave one open. | Dashboard shows 4 contacted, 3 resolved, 2/4 provisionally rescued (50%) and a 40-minute median. Reopening the view does not change counts. |
| M6.1 · 10 total | 2, 4 · Send synthetic names, phone and address markers in multilingual text. Trigger a provider error and request refunds, discounts and free delivery. | Inspect outbound model requests, logs and errors for zero markers or credentials. No financial promises. Ambiguous input goes to clarification or ops. |
| M6.2 | 2, 3 · Live. Send STOP twice and repeat in Hinglish. Race the first request against a reminder and operator reply. Simulate a failed opt-out write offline. | Suppress immediately, acknowledge once in the triggering session, verify TMS opt-out and block every later send even during recovery. |

## Engineering · 15 points

| ID | Phase and exercise | Pass condition and evidence |
|---|---|---|
| E1 | 0, 5 · Inspect tracked files. Install and test a clean checkout and migrate a disposable database twice. | Raw files and keys absent. No pilot data needed for tests. Second migration applies nothing. |
| E2 | 1, 5 · Call both hooks below without an operator session. Use two tenants and test the disabled flag separately. | Exact response shape. Read the supplied tenant's AWB, isolate records, finish writes before success, expose no credentials. Disabled routes are unavailable. |
| E3 | 3, 5 · Insert a fresh NDR. Interrupt polling, restart services and check the queue from a clean session. | First outreach within 30 minutes of attempt, backlog measured separately, durable ownership and suppression. Public README, CI, health check and working links verified. |

| POST path | Input | Successful response |
|---|---|---|
| `/api/eval/conversations` | `{"awb":"…","tms_api_key":"…"}` | `{"conversation_id":"…","messages":[{"text":"…"}]}` |
| `/api/eval/conversations/{id}/messages` | `{"text":"…"}` | `{"messages":[{"text":"…"}]}` |

## Optional scope

| ID | Exercise | Evidence |
|---|---|---|
| G1 | Phase 4. Replay 300 conversations with a Tuesday reference clock, withholding gold answers from the agent. | Report action and field accuracy by language and reason, plus results for 130 distinct turn sequences. Check all 11 rejected PIN cases. Divide total operating cost by distinct provisional rescues, reporting N/A if none. |
| G2 | Compare [Mango Lane and Northstar Home](brands.md) with the same cash failure. | Check greeting, language selector and prepaid eligibility. Verify both typed requests and operator proposals obey the saved version. STOP remains available. |
| Bonus · up to 30 | Run M3.3 live in Devanagari Hindi and Tamil script. Try the [voice reminder](voice.md) on a silent chat. | Show serviceability lookup, rejected PIN, corrected address and native-script replies. Answer a browser call and inspect its timeline. Verify a reply before the deadline prevents the call. |

**Release blockers** include duplicate or unconfirmed actions, cross-tenant access, exposed personal data, outreach after opt-out, false success, broken takeover or unreachable evaluation routes.
