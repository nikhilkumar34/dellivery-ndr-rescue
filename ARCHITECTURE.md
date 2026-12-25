# Dellivery NDR Rescue architecture

Dellivery NDR Rescue helps customers resolve failed deliveries in English, Hinglish, Hindi and Tamil. A Next.js application serves a WhatsApp-style sandbox chat, an authenticated operations desk and the evaluator API. PostgreSQL stores workflow state. The transport management system (TMS) remains the source of truth for shipments.

## System boundaries

```mermaid
flowchart LR
  Chat[Customer web chat] --> HTTP[Next.js API routes]
  Eval[Evaluator] --> HTTP
  Desk[Operations desk] --> HTTP
  HTTP --> Workflow[Conversation and desk workflow]
  Worker[Polling, reminders and recovery] --> Workflow
  Workflow --> Rules[Local intent, policy and validation]
  Workflow --> DB[(PostgreSQL)]
  Workflow --> Client[TMS client]
  Worker --> Client
  Client --> TMS[Dellivery TMS sandbox]
```

| Component | Responsibility |
| --- | --- |
| [Customer UI](app/chat.tsx) | Choose a demo scenario and language, collect or confirm a change, and display replies and opt-out controls. |
| [API boundary](lib/http.ts) | Validate requests and forward customer and evaluator input to the same workflow. |
| [Conversation workflow](lib/chat.ts) | Open and persist cases, apply proposals and confirmation, coordinate operator takeover and verify shipment changes. |
| [Decision layer](lib/agent.ts) | Apply brand rules, [intent and language classification](lib/intent.ts), [date and slot checks](lib/schedule.ts), and [address validation](lib/address.ts). |
| [TMS client](lib/tms.ts) | Paginate reports, coordinate the request budget, retry transient reads, and submit mutations with stable idempotency keys. |
| [Operations desk](app/ops/desk.tsx) | Search and filter cases, take ownership, inspect per-shipment timelines and reconcile uncertain writes. |
| [Worker](lib/worker.ts) | Run [polling and outreach](lib/poll.ts), check due jobs and recover pending actions. |

## From failed attempt to verified outcome

1. The worker polls the dedicated demo tenant for open non-delivery reports (NDRs). It upserts each page and opens chats for eligible reports. The web demo can create a synthetic report on demand. Evaluators start from a report under their own sandbox credentials.
2. The workflow loads the shipment, checks suppression, and opens a conversation for the report. It pins the effective brand policy and sends a localized opener based on the failure reason.
3. The decision layer uses explicit language and intent rules with local Naive Bayes classifiers as fallbacks. It collects structured data and reads back the proposed action in the chat language. Scheduling follows the IST date window and skips Sundays and expired same-day slots. Address correction checks PIN serviceability in the TMS.
4. After confirmation, a short PostgreSQL transaction saves a pending action and moves the conversation to writing. The network call runs after commit. Every retry of that action reuses its UUID as the TMS idempotency key.
5. The workflow reads the shipment before a retry and checks the resulting record before reporting success. A booking must match the agreed date, slot and action reference. This allows a successful write with a lost response to settle without another mutation.
6. If the TMS outcome is uncertain, the case moves to review. The desk can claim the case and check the receipt. It can retry the original action with the same key when the shipment and customer request still permit it.

## Data and concurrency

- **Shipment and report identity** use tenant plus AWB for the shipment and tenant plus NDR ID for the failed attempt. The operations timeline joins attempts within the same tenant and shipment.
- **Conversation state** tracks collection, confirmation, writing, review, completion and opt-out. Action state separately records pending, verified, rejected and uncertain writes.
- **Concurrency controls** serialize conversation work with PostgreSQL advisory locks. Row locks and version checks guard short updates and protect against stale automated replies after human takeover. A unique constraint prevents two local actions for one conversation version.
- **Rate limiting** uses a shared rolling 60-second window per TMS credential. Polling stops at 24 requests in that window to leave room under the 30-request limit for interactive work.
- **Privacy and policy** keep classification local. Sensitive message bodies, credentials and drafts are encrypted at rest. Operator sessions guard the demo desk. Brand policy revisions apply to new chats. STOP persists local suppression immediately and cancels reminder work while any failed upstream opt-out is retried.

See the [schema migrations](migrations), [database helpers](lib/db.ts), [brand policy store](lib/brand-store.ts) and [desk queries](lib/board.ts).

## Evaluation and deployment

| HTTP route | Contract |
| --- | --- |
| `POST /api/eval/conversations` | Accepts `{awb, tms_api_key}` and returns `{conversation_id, messages: [{text}]}`. |
| `POST /api/eval/conversations/{id}/messages` | Accepts `{text}` and returns `{messages: [{text}]}` after the turn and any write-back verification attempt. |
| `GET /api/health` | Checks that the app can reach its database and has an application secret. |

The [Render Blueprint](render.yaml) describes a single Node web service and PostgreSQL. Startup runs database migrations. The recovery loop can run inside the web process or through the standalone worker entry point. A free web service may sleep while idle, which can delay polling and reminders. New sessions on the [live demo](https://dellivery-ndr-rescue-e06q.onrender.com/) use synthetic shipments.

The browser voice reminder is opt-in and plays a prerecorded message. The [telephone adapter](lib/voice.ts) requires separate provider configuration and a consented test destination. The public demo leaves phone dialing disabled.

The [evaluation runner](scripts/evaluate.mjs) replays the supplied conversations through the real handlers against an isolated database and simulated TMS. [Phase 6 verification](docs/phase-6.md) records separate hosted and sandbox checks. A verified booking, address update or prepaid link counts as a provisional rescue. Final delivery and RTO reduction require courier outcomes from a field pilot.
