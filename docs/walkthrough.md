# Dellivery NDR Rescue · 20-minute walkthrough

[Chat](https://dellivery-ndr-rescue-e06q.onrender.com) · [Desk](https://dellivery-ndr-rescue-e06q.onrender.com/ops) · [Release checks](release.md) · [Evaluation](evaluation.md)

**Before sharing your screen** open the chat and sign in to the desk in a second tab. Keep the private access file, address bar, cookies and environment variables out of the recording. Use fabricated data. Open the code files below and keep a terminal ready for the failure test. If the free service is waking up, start with discovery.

## 0–3 minutes · Who is losing time?

“A failed cash-on-delivery attempt lands in the transport system as a non-delivery report. Forty agents in Gurugram work through a spreadsheet and call customers. They reach about 35%. By the time a customer answers, the parcel can already be heading back. Every return costs the brand ₹150–₹200 in freight.”

[Discovery](discovery.md) puts the 18% first-attempt failure rate in context. Of the 2,000 supplied failures, 1,027 involve unreachable customers or requests for later delivery. Start with scheduling because it addresses 51.4% of those reports.

For four weeks, target a return rate below 24% from the reported 31%, delivery on more than 70% of completed reattempts and median resolution under two hours. Confirm the baseline denominator and follow-up window before comparing cohorts.

## 3–8 minutes · Show one customer's decision

| Action | What the audience should see |
|---|---|
| Choose the missed-delivery scenario in Hindi. Start without replying. Find the chat code on the desk. | A localized opening and one report in the demo tenant. |
| On Sunday 27 December send `आज सुबह`. Then send `कल शाम`. | Sunday is unavailable. The new proposal names Monday 28 December and the evening slot. On other days use an eligible non-Sunday date. |
| Before confirming, send `कल सुबह`. Check the readback and then send `हाँ`. | The morning slot replaces the evening proposal. Only the agreed slot should be written. |
| Refresh the desk detail and show the timeline. | Compare the latest proposal, consent, action and verified event. The TMS read must match the booked date, slot and reference. A scheduled attempt remains a provisional rescue. |

For an address demonstration use `Flat 9, Demo Street, near Test Gate, city Bengaluru, PIN 999999`, then `560038` in a fresh address-issue chat. Show the serviceability rejection and the corrected full address before approval.

The [separate release check](../scripts/release-check.mjs) reads the sandbox directly. It books **evening** for a different synthetic report. Evaluation tenants never appear on the demo desk.

## 8–12 minutes · Explain a request from entry to receipt

1. Open [HTTP routing](../lib/http.ts) and [TMS lookup](../lib/tms.ts). Follow an evaluator AWB and tenant key. The demo tenant alone feeds polling and the operator view. Show [the identical-AWB isolation test](../tests/phase4.test.mjs).
2. Open [intent](../lib/intent.ts) and [agent rules](../lib/agent.ts). The model scores known vocabulary locally. No external model receives a transcript. Explain the narrow set of permitted actions, refusal of financial promises, masked list and encrypted message storage. Authorized operators can read case details.
3. In [chat.ts](../lib/chat.ts) find `turn`, `enqueue`, `execute` and `matches`. A correction changes the proposal version. A confirmed action keeps its identity across retries. Read shipment state before retrying. If the TMS committed but lost the response, the matching receipt lets us finish safely.
4. Show the failure test below. When the booking endpoint keeps returning 503, three attempts reuse one key. The customer hears that the desk is checking. A repeated yes causes no new booking. Explain why an uncertain case needs review. Take ownership and check the TMS receipt first. A matching receipt completes the case without another write. With no receipt, check for newer customer instructions and conflicting shipment changes before retrying the original confirmed action. See [Phase 6](phase-6.md).

```sh
node --env-file=.env --import tsx --test --test-name-pattern="TMS write outage|lost response" tests/*.test.mjs
```

## 12–15 minutes · Give control to an operator

To show [brand settings](brands.md), compare **Cash unavailable** for Mango Lane and Northstar Home. Only Mango Lane offers a prepaid link by default. Show the language selector and open the desk preview to explain how each chat keeps its policy version.

For the [voice demo](voice.md), select **Try a voice reminder** and wait without typing. Open the desk while you wait. Answer the incoming browser call, listen to the localized reminder and show the call events. The customer still needs to choose and confirm changes in chat. The separate telephone integration remains disabled on the free deployment.

Start a fresh silent chat. Search the code on the desk, take over and send “I can help arrange another attempt.” Reply from the customer tab. Show that automation stays quiet. Send `STOP` and show the stopped state and disabled sending. Explain that local suppression survives upstream failure. Without a response the normal policy is one reminder at 30 minutes and desk handoff at 60 minutes.

Explain the scope choices. Polling works with the supplied API and handles paginated backlog. Web chat makes the full journey accessible from a link. Local classification and explicit consent rules make decisions inspectable within five days. The trade-offs are slower intake, sensitivity to unfamiliar phrasing and no production WhatsApp delivery receipts.

## 15–18 minutes · Answer the ops head

> “The customer approved the evening slot and our system booked morning. That risks a second failed trip and extra freight. I’ll ask dispatch to hold that attempt now, put this case under human control and check which other bookings could be affected. I’ll update you in 15 minutes with the scope and the next action.”

- Compare the last approved proposal and its version with the action payload, timestamp, TMS receipt and courier manifest. Preserve the audit trail. Check for a stale confirmation, a retry or an IST conversion error.
- Ask dispatch what can still be changed. Get agreement from the customer through an allowed channel before correcting the slot. Respect opt-outs. Verify the corrected record before communicating success. The pilot has no automatic undo.
- Compare confirmed and booked slots across the affected release window, including records around midnight. Escalate any pattern and pause affected automation with the deployment owner. Add a regression reproducing the exact sequence. Resume after the fix and reconciliation pass.

## 18–20 minutes · Cost and week one

“300 supplied conversations passed, covering 130 distinct sequences and 183 provisional rescues. Repeated examples limit what this tells us about new customers. With the illustrative ₹2,020 batch cost, each provisional rescue costs ₹11.04. At ₹10 each our budget is ₹1,830, so that scenario runs ₹190 over.”

Use [the cost assumptions](evaluation.md#cost-per-provisional-rescue). The free pilot has no incremental vendor charge in this model. Labour and freight are excluded. A prepaid link is still awaiting payment. A confirmed return is resolved but never counted as rescued.

In week one, segment by brand and language. Review outreach within 30 minutes, reply rate, wrong or duplicate bookings, opt-outs, handoffs, TMS errors, open ages, median resolution and provisional rescues per contacted shipment. Investigate every wrong booking and post-STOP send. Compare mature RTO and completed reattempt delivery rates with equivalent cohorts later.

## Two practice runs

- **Run A, normal flow.** Time the six sections. Demonstrate the correction and desk takeover live. Finish by explaining what the rescue percentage leaves out.
- **Run B, degraded TMS.** Replace the successful booking demonstration with the local failure test. Explain how the lost-response case differs from a persistent outage. Deliver the ops-head response aloud, then finish with the cost calculation. Leave the live service untouched.

## Submission text

Dellivery NDR Rescue helps customers recover failed deliveries in English, Hindi, Hinglish and Tamil. Customers can reschedule, correct an address with PIN serviceability checks, request a prepaid link or confirm a return. The service verifies changes against the TMS and gives the operations desk a timeline, human takeover and recovery metrics. The repository includes a 300-conversation evaluation and cost analysis.

[Live application](https://dellivery-ndr-rescue-e06q.onrender.com) · [Public repository](https://github.com/nikhilkumar34/dellivery-ndr-rescue) · [Operator sign-in](https://dellivery-ndr-rescue-e06q.onrender.com/ops) · [Discovery](discovery.md) · [Test results](evaluation.md)
