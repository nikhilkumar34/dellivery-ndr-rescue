# Phase 6 · Release checks

## Customer conversations

- After a proposed booking, send `STOP, please`. The TMS should show one opt-out. Further turns receive no reply. A completed chat also has a localized stop button.
- Try `tomorrow morning`, `next week instead` and `yes`. The second turn invalidates the old slot. The third cannot authorize a change. An explicit payment request and confirmation are required to trigger a link.
- Start with `Flat 8, Test Road, near Test Park, city Bengaluru, PIN 560038`. Send `Actually change the house number to 18`. The road and landmark must remain. A follow-up `wrong PIN, 56003 instead` invalidates the old PIN. Supply a serviceable six-digit replacement, review the whole address and confirm.

## Operations

Use **Take over** and try `You get 10% off on this order.` The server rejects financial offers in free text and change proposals. Clear the text and use **Send policy reply** for an approved refusal in the chat language. Free-text screening is rule-based. Review novel paraphrases during the pilot.

The shipment timeline groups conversations by tenant and AWB. Each event shows the attempt and relevant actions show a shortened reference. **Open chat** switches to a different attempt. The message pane and owner stay specific to the selected case.

When a write is uncertain, claim the case and select **Check TMS receipt**. A matching action settles without a new write. Missing receipts remain under review. Check with dispatch before using **Retry original change**. That path reuses the confirmed payload and idempotency key, with another read before any mutation. New customer messages, changed shipment state, expired slots or invalid PINs block the retry. Escalate conflicts to dispatch. Releasing an unresolved case preserves the review job. Pending writes remain locked.

For a late wake after both timers expire, the worker reads the current shipment. An eligible text reminder less than 24 hours overdue is delivered once with the original response window. Ownership, replies and suppression take precedence. The worker skips stale calls and sends unresolved or unverifiable cases to the desk. External opt-outs stop outreach. The timeline records delays and skips. Free hosting may sleep, so use an always-running worker for a guaranteed schedule.

## Reproduce

Run the local suite on a migrated development database and the hosted tests only against the pilot. The hosted checks create synthetic shipments and update their sandbox state. The optional desk run reads the private operator file and tests an in-browser voice reminder without dialing a telephone.

```sh
node --env-file=.env --import tsx --test tests/*.test.mjs
npm run --silent evaluate -- --json
node --import tsx scripts/release-check.mjs
node --import tsx scripts/phase6-live.mjs --desk
```

For the failure rehearsal, run the following cases in isolation. They simulate persistent 503s, delayed receipts, concurrent timer sweeps and multiple attempts without injecting failures into the deployment.

```sh
node --env-file=.env --import tsx --test --test-name-pattern="operator reconciliation|delayed wake|late wake|shipment history" tests/phase3.test.mjs
```

The [release guide](release.md) includes the real Sunday check. The [walkthrough](walkthrough.md) covers the incident response, scope choices and first-week metrics.
