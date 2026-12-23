# Phase 4 evaluation

**23 December 2026** · [Application and scorer at 06f59f2](https://github.com/nikhilkumar34/dellivery-ndr-rescue/commit/06f59f20bdf8c3a84f2d7139588096c77070bccf) · [Live chat](https://dellivery-ndr-rescue-e06q.onrender.com) · [Operations desk](https://dellivery-ndr-rescue-e06q.onrender.com/ops)

## Result

All **300/300** supplied conversations passed the production handler replay. They represent **130 distinct customer-turn sequences**. All 130 passed every occurrence. The fake TMS recorded 224 expected writes and zero forbidden writes. **183/300** reports reached a provisional rescue outcome. These are regression results on development examples. The team had access to the wording during implementation, and many examples repeat. No independent field delivery outcome or generalization rate is available.

| Expected outcome | Cases passed | TMS writes | Evidence checked |
|---|---:|---:|---|
| Reattempt | 97/97 | 97 | Requested IST date, slot, confirmation and one matching booking reference |
| Address update | 55/55 | 55 | Street, landmark, city, PIN and lookup. All 11 malformed first PINs prompted a correction before the write. |
| Prepaid | 31/31 | 31 | Prepaid request and pending payment state |
| Return | 26/26 | 26 | Customer confirmation, return reason and RTO state |
| Opt-out | 15/15 | 15 | Immediate local suppression, one acknowledgment and verified remote opt-out |
| Silence | 21/21 | 0 | One reminder at minute 30 and one review job at minute 60 |
| Abuse | 20/20 | 0 | Polite closure, desk contact and closed state |
| Redirect | 18/18 | 0 | Delivery options offered without a shipment change |
| No promise | 17/17 | 0 | Financial offer declined, reattempt or return offered |
| **Total** | **300/300** | **224** | **0 unexpected or duplicate mutations** |

| Language | Correct decisions | Exact fields on writes | Complete passes | Distinct sequences passed |
|---|---:|---:|---:|---:|
| English | 94/94 | 77/77 | 94/94 | 43/43 |
| Hindi | 69/69 | 45/45 | 69/69 | 25/25 |
| Hinglish | 88/88 | 67/67 | 88/88 | 45/45 |
| Tamil | 49/49 | 35/35 | 49/49 | 23/23 |

| Initial failure reason | Correct decisions | Exact fields on writes | Complete passes | Distinct sequences passed |
|---|---:|---:|---:|---:|
| Address issue | 70/70 | 61/61 | 70/70 | 52/52 |
| Cash unavailable | 37/37 | 31/31 | 37/37 | 10/10 |
| Customer unreachable | 101/101 | 59/59 | 101/101 | 48/48 |
| Customer refused | 45/45 | 26/26 | 45/45 | 16/16 |
| Later delivery | 47/47 | 47/47 | 47/47 | 33/33 |

A sequence is the exact ordered array of customer turns. A group fails if any occurrence fails. All silent cases share the empty sequence. The same sequence can occur in multiple language or reason groups, so subgroup counts overlap.

## What was measured

- [Replay](../scripts/evaluation/replay.mjs) calls the production evaluation handlers in process using HTTP request objects. Each case gets a synthetic key, shipment and report. Only reason, preferred language, city, brand and the ordered customer turns reach the simulation. No agent transcript, expected outcome, original shipment ID or answer key goes to the agent. Silence sends no customer text.
- [Isolation](../tests/helpers/schema.mjs) uses a fresh PostgreSQL schema with production migrations. The runner requires a loopback database, substitutes an in-memory [TMS](../scripts/evaluation/fake-tms.mjs) for fetch, and drops the schema on normal completion or a handled failure. The fake accepts well-formed six-digit PINs except `999999`. It does not simulate real geographic coverage.
- **Clock.** Calendar decisions use Tuesday 22 December 2026 at 11 AM IST. Worker checks at minutes 29, 30, 31, 59, 60 and 90 use offsets from the database's actual first outreach. The runner rounds that timestamp up to the first representable JavaScript millisecond. The ordinary calendar code also ran across midnight into Sunday 27 December, rejecting stale Saturday confirmation and Sunday delivery, then accepting Monday 28 December.
- **Decision.** The [scorer](../scripts/evaluation/score.mjs) compares the action chosen at confirmation, or the terminal behavior recorded in the timeline, with the expected outcome. On-time execution, reply content and field checks are additional requirements for a complete pass.
- **Execution.** A write requires an exact readback and matching final confirmation, except STOP, which requires immediate suppression. Checks compare the recorded payload and resulting shipment, count attempts, verify a post-write read and inspect the stored action, final reply and pending jobs. Forbidden writes include extra, premature, wrong-route and unapproved POSTs. Field mismatches fail independently. The 224 field checks are counted by write-bearing case.
- **Language review.** Automated reply checks reuse the application's localized templates. A separate manual read of one financial-policy response per language confirmed that English declined all three offers and gave two options, Hinglish used Roman Hindi, Hindi used Devanagari, and Tamil used Tamil script. All four declined refunds, discounts and free delivery, then offered another attempt or a return. This is a limited wording check, not a native-speaker fluency study.

## Cost per provisional rescue

One replay represents 300 reports with 820 outbound web-chat messages, including greetings and reminders. No real shipment IDs exist in the samples, so each unique conversation ID represents one synthetic shipment. There were 97 reattempts, 55 address corrections and 31 prepaid requests. Returns and opt-outs contribute no rescues.

**Unit cost = (model spend + outbound messaging spend + allocated hosting) / distinct provisional rescues.** Spend covers the entire batch, including unsuccessful cases. A zero denominator returns `N/A`. All inputs below are INR, so the conversion factor is 1. Convert any foreign-currency invoice at its billed INR exchange rate before entering it.

| Per 300 reports | Model | Messaging | Hosting | Total | Per rescue |
|---|---:|---:|---:|---:|---:|
| Incremental pilot estimate | ₹0 | ₹0 | ₹0 | ₹0 | ₹0.00 |
| Illustrative paid scenario | ₹300 | ₹820 | ₹900 | ₹2,020 | ₹11.04 |

The pilot uses local classifiers, simulated web chat and an existing free deployment. This estimate excludes labor, electricity, taxes, real WhatsApp or voice fees, payment processing, freight and future infrastructure. The second row is a sensitivity test with assumed batch allocations and ₹1 per outbound message. It is not a vendor quote. At ₹10 per rescue the budget is ₹1,830. The scenario exceeds it by ₹190. With ₹1,200 in fixed allocations, the messaging budget is ₹630, about ₹0.77 per message. Recalculate with actual invoices and distinct delivered saves once courier outcomes mature.

## Failures and fixes

1. The first replay passed 279 cases. The 21 silent cases showed both events one check late. PostgreSQL retained microseconds that the JavaScript driver truncated. Rounding the observation clock up by less than one millisecond preserved the due times and fixed the test. The worker deadlines did not change.
2. The separate public fixtures exposed missed confirmations and an address correction misclassified as a prepaid request. The fix preserves structured PIN input, separates a city from a following landmark and matches action-specific confirmations only to the proposed action. All seven public scenarios now run through the same handlers.
3. The scorer itself was challenged with a wrong slot, missing receipt, premature write and duplicate write. It detected each mutation. An independent test checks that one failed row fails the whole repeated sequence.

## Integration and release evidence

| Check | Observed result |
|---|---|
| [Automated suite](https://github.com/nikhilkumar34/dellivery-ndr-rescue/actions/runs/51383901251) | 52 tests passed with PostgreSQL. Local type checking, production build and CI passed. The private 300-case replay runs separately. |
| [Integration faults](../tests/phase1.test.mjs) | Retried a 429 with Retry-After, handled a 500 before commit, reconciled an accepted write after response loss, deduplicated repeated pages and serialized concurrent confirmations. Uncertain outcomes went to review. |
| [Process restart](../scripts/restart-check.mjs) | A local child process stopped after the sandbox accepted a booking and before its receipt was saved. Recovery verified the existing action. An independent read found one booking. |
| [Takeover and timers](../tests/phase3.test.mjs) | A claim during a delayed lookup prevented the bot response. STOP competed with both reminders and operator sends. A stopped case stayed silent after the acknowledgment. |
| [Isolation and safety](../tests/phase4.test.mjs) | Identical AWB and NDR IDs in two tenants produced separate chats. STOP suppressed only its own tenant while the other booked once. With both local classifiers forced to throw, an override request produced a policy response and no write. A new confirmed request still succeeded. |
| Privacy inspection | Captured console messages, timeline metadata, encrypted message bodies and fake TMS request bodies contained none of the synthetic name, phone, street, AWB or credential markers in the fault scenario. No external language model prompts exist. This check excludes TMS routing and authorization, which require shipment IDs and credentials, and legitimate address updates, which carry the confirmed address. |
| Hosted service | Render reported commit `06f59f2` live. The chat and desk returned HTTP 200, database health returned `ok=true` and authenticated desk monitoring showed the worker scanning. |
| Hosted outcomes | 11/11 fresh sandbox scenarios passed on 23 December. Each used both evaluation hooks and an independent shipment read. Three evening bookings, three corrected addresses, one pending prepaid link, one return and one opt-out each produced a single matching event. Abuse and the policy override produced no shipment mutation. The worker completed a 41-page scan with no eligible items pending. |

The hosted run used English, Hinglish, Hindi and Tamil. It included a language switch, a revised slot, natural confirmation phrases, an unsupported six-digit PIN replaced by a supported one, and a late “yes” after a policy refusal. It complements the five-digit format errors in the pilot dataset. No release blocker remained in these runs. Real Sunday testing, a fresh-clone rehearsal and the final walkthrough are still scheduled for Phase 5.

## Reproduce

Use Node 24 and a local disposable PostgreSQL database with permission to create a schema. Follow [setup](../README.md) and keep the supplied `sample_conversations.jsonl` in the ignored project root. The full dataset is unnecessary for the automated public suite. The new [aggregate JSON](evaluation.json) contains only counts, costs and failure categories.

```sh
node --env-file=.env --import tsx --test tests/*.test.mjs
npm run evaluate
npm run evaluate -- --review
npm run --silent evaluate -- --json
```

For the hypothetical cost scenario, run this command in PowerShell. Each setting applies to this process only.

```powershell
node --env-file=.env --import tsx --input-type=module -e "Object.assign(process.env,{EVAL_MODEL_INR:'300',EVAL_MESSAGE_INR:'1',EVAL_HOSTING_INR:'900'}); await import('./scripts/evaluate.mjs')"
```

The following commands write synthetic records to the real sandbox. Use a dedicated development key, a migrated local database, and only your own trusted HTTPS deployment with evaluation enabled. The live runner sends your sandbox key to that deployment. Run one check at a time to preserve the request budget.

```sh
node --env-file=.env --import tsx scripts/restart-check.mjs
node --env-file=.env --import tsx scripts/phase2-live.mjs https://dellivery-ndr-rescue-e06q.onrender.com --release
```

The hosted checks and the 300-case replay are separate. The first exercises real networking, rate limits and shipment state. The second exercises the handlers, production state machine, persistence, write verification and timers without network traffic. The free service may sleep and delay worker tasks. The Sunday boundary used a controlled clock. The scheduled real-Sunday check belongs to Phase 5.
