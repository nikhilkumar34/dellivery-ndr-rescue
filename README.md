# Dellivery NDR Rescue

[Open the live chat](https://dellivery-ndr-rescue-e06q.onrender.com) · [Operations desk](https://dellivery-ndr-rescue-e06q.onrender.com/ops) · [Database health](https://dellivery-ndr-rescue-e06q.onrender.com/api/health)

**Phase 5 · Release candidate.** Choose one of five failed-delivery scenarios and chat in English, Hinglish, Hindi or Tamil. The first message creates a synthetic sandbox shipment. The agent can schedule a reattempt, correct an address, request a prepaid link or confirm a return. It reads the proposal back and checks the TMS before reporting success.

See [Phase 6 verification](docs/phase-6.md) for opt-outs, address edits, desk recovery and the hosted regression checks.

Start with the [20-minute walkthrough](docs/walkthrough.md) for a guided demo. The [release guide](docs/release.md) covers reviewer access, architecture, environment settings, live evidence, Sunday verification and rollback.

**Compare brand policies** by choosing **Cash unavailable** and switching between **Mango Lane** and **Northstar Home** on a new chat. Try `pay online` for each. Open **Brand settings** on the desk to preview and publish changes to tone, languages and actions. See the [G2 walkthrough](docs/brands.md).

**Try a voice reminder** on a new chat and keep the tab open without replying for 12–30 seconds. Answer the incoming in-browser call to hear a recorded reminder in your chosen language. Decline or send **STOP** at any time during the call. This replaces the single text reminder. [Voice setup and testing](docs/voice.md) covers the separate Twilio phone adapter, disabled by default.

Try **Address issue** with the sample address. Change the PIN to `999999`, then send `560038` and check that the other details are preserved. Confirm to save. Use a fresh shipment for another test. Sending **STOP** opts out immediately. Only use fictional data.

To try takeover, choose **Start without replying** and open **Operations desk** in a second tab. Sign in with your private operator code. Search for the six-character chat code, select **Take over** and send a reply. The customer tab updates automatically. Only the assigned operator can propose a change. The customer must approve it before the operator completes it.

While running, the worker polls the dedicated demo tenant and checks silence timers. The default reminder is due after 30 minutes, with handoff at 60 minutes from first contact. Sleeping on free Render can delay either step.

- [Discovery note](docs/discovery.md) covers the current workflow, scope, success measures and open decisions.
- [Acceptance matrix](docs/test-matrix.md) maps the rubric to test cases, expected outcomes and live evidence.
- [Phase 1 verification](docs/phase-1.md) explains the failure tests, recovery model and deployment limits.
- [Phase 2 verification](docs/phase-2.md) covers the language model, opt-out boundaries, sample replay and live sandbox checks.
- [Phase 3 verification](docs/phase-3.md) covers operator access, queue metrics, takeover, worker behavior and test evidence.
- [Phase 4 evaluation](docs/evaluation.md) reports action and execution accuracy, live TMS checks, failure tests and estimated rupees per provisional rescue.

## Run the setup checks

Use Node.js 24, npm and Git in a cloned checkout. The tests use a fake TMS and need no sandbox credentials or pilot files.

```sh
npm ci
npm test
```

Without an exported `DATABASE_URL`, database tests are skipped. GitHub Actions provisions PostgreSQL and runs the full suite on each push and pull request.

## Replay the pilot

With the private `sample_conversations.jsonl` in the project root and a local PostgreSQL connection in `.env`, run `npm run evaluate`. The runner creates an isolated schema, uses the production evaluation handlers with an in-memory TMS, and drops the schema on exit. It rejects remote database URLs. The 300 conversations include repeated wording, so it also scores the 130 distinct sequences. A mismatch exits with a nonzero status.

Use `npm run evaluate -- --review` for a safe sample of policy replies or `npm run --silent evaluate -- --json` for aggregate results. The [evaluation guide](docs/evaluation.md) explains cost inputs and separate hosted tests. The old `scripts/replay-agent.mjs` checks only the decision layer.

## Initialize a development database

Use an empty PostgreSQL database dedicated to this project. The setup was tested on PostgreSQL 17. With PostgreSQL command-line tools and an account that can create databases, run the following in PowerShell.

```powershell
createdb ndr_rescue_dev
Copy-Item -LiteralPath .env.example -Destination .env
```

Set `DATABASE_URL` in the new `.env` to match your database role and host. Skip the copy if you already have a local `.env`. A process-level `DATABASE_URL` takes precedence. Set `APP_SECRET` to a private random value of at least 32 characters. Keep it stable across processes and restarts. It protects stored credentials and messages and scopes tenant IDs. A new value cannot read existing records.

```sh
npm run db:migrate
npm run db:migrate
node scripts/setup-desk.mjs
```

The first migration run creates the `ndr` schema, tables and indexes. The second should report no pending migrations. The desk setup generates two random operator codes in the ignored file `pilot-private/ops-access.txt` and adds their hashes to `.env`. These codes work only on servers configured with the matching hashes.

## Run the application

```sh
node --env-file=.env --import tsx --test tests/*.test.mjs
npm run typecheck
npm run build
npm start
```

Use a disposable database for tests. For development, run `npm run dev` instead of building and starting. Open [the chat](http://localhost:3000) and check [database health](http://localhost:3000/api/health). A new chat creates a new sandbox shipment. Never enter real customer information.

The demo provisions one dedicated sandbox tenant on demand when `TMS_API_KEY` is empty. For a development key use the [TMS sandbox](https://d2fx6o52qv8n2b.cloudfront.net/) and store its response only in your local environment. Run `npm run scan` to ingest the development tenant’s open reports once. Set `POLL_DEMO=true` for continuous polling and outreach on the demo tenant. Evaluation credentials are never selected for polling.

Set `RECOVER_IN_WEB=true` to run recovery every 15 seconds while the server is active. For a standalone process set it to false and start `npm run worker` with the same database and secret. The [Render Blueprint](render.yaml) uses the web process for recovery, runs migrations on startup and generates the deployment secret.

## Evaluation API

Set `ENABLE_EVAL=true` on the server to expose the following JSON routes. They return 404 when disabled. The first call reads only the supplied tenant's AWB. Treat the returned conversation ID as a private access token.

| POST path | JSON input | Successful response |
|---|---|---|
| `/api/eval/conversations` | `{"awb":"…","tms_api_key":"…"}` | `{"conversation_id":"…","messages":[{"text":"…"}]}` |
| `/api/eval/conversations/{id}/messages` | `{"text":"tomorrow evening"}` then `{"text":"yes"}` | `{"messages":[{"text":"…"}]}` per turn |

Dates follow IST. Today through three days ahead are eligible, excluding Sundays. Choose morning, afternoon or evening. Send a new slot before confirming to replace the proposal.

Keep the original pilot pack, environment files and raw traces outside version control. Use the fabricated records under [tests/fixtures](tests/fixtures) for public examples. Never paste customer details, secrets or unredacted API responses into issues or CI output.
