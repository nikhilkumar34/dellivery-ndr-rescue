# Dellivery NDR Rescue

**Pilot decision · 22 December 2026**

Give customers a way to correct a failed delivery in chat before the courier starts a return. Let the Gurugram desk handle disputes and exceptions. A booking counts as progress. Only the courier’s final delivery record tells us whether the parcel arrived.

## Where the current process loses time

About 18% of cash-on-delivery (COD) shipments fail on the first attempt. The courier records a non-delivery report (NDR) in the transport management system (TMS). Forty desk agents work through a spreadsheet and call customers. They reach roughly 35%, often after the courier has marked the parcel for return. Each return to origin (RTO) costs the brand ₹150–₹200 in freight.

| Who | What they need at the point of failure |
|---|---|
| Customer | Understand what went wrong in their language, correct it or decline without pressure. |
| Desk agent | See the conversation and outstanding action, take control and avoid asking for the same details twice. |
| Courier | Find one accurate instruction in the TMS before the next run. Duplicate bookings can lead to penalties. |
| Ops lead | Spot overdue cases, failed writes and wrong bookings while there is time to intervene. |
| Brand | Reduce returns without unauthorized promises and see the cost per recovered shipment. |

## Where to start

Of 2,000 pilot reports, 757 concern unreachable customers and 270 request later delivery. A single scheduling flow addresses **1,027 reports (51.4%)**. The next largest group is address issues (462), followed by refusals (266) and cash unavailable (245). These counts describe opportunities. They cannot predict how many customers will accept a new attempt.

The desk needs the attempt number because 1,015 records already describe a second attempt. Of the 2,000 reports, 613 lack a language preference. Offer a short language choice when that field is empty, then follow the customer’s replies in English, Hinglish, Hindi or Tamil.

*Evidence — client brief, operations kickoff and pilot pack v1.1. The file contains failed deliveries only. It cannot establish a network failure rate or a final return rate.*

<div style="break-before: page"></div>

## How the pilot works

1. Poll for new NDRs and open a mobile WhatsApp-style web chat within 30 minutes of failure. Tailor the first question to the reason. The desk can take over at any time.
2. Offer a morning, afternoon or evening slot from today through three days ahead in India, excluding Sundays. For address issues, collect the house, street, landmark, city and serviceable PIN. For COD issues, offer prepaid through the TMS. Confirm a firm refusal before recording a return.
3. Read back the exact change. After confirmation, write once and verify the TMS result. If the reply is lost, check the shipment and reuse the same action key. Route uncertainty to the desk. Record each step on the shipment timeline.
4. Send one reminder after silence, then hand off. End abuse politely. On STOP, suppress outreach immediately and register the opt-out. Mask personal details before model calls and logging.

**Outside the pilot** are production messaging, unrestricted phone outreach, routing, payment collection and refund decisions. The TMS sends payment links. The agent cannot promise refunds, discounts or free delivery. The [voice pilot](voice.md) offers an opt-in call as the single reminder.

## How we will judge the first four weeks

| Measure | Definition and decision |
|---|---|
| Timely outreach | Aim for 100% of eligible new NDRs within 30 minutes of the attempt. Count first messages and customer replies separately. Report suppressed cases and historical backlog separately. |
| Return rate | Reduce the reported 31% to **below 24%**. Compare final returns per shipment in equivalent pilot-brand cohorts after the same follow-up period. Confirm the original denominator first. |
| Reattempt success | **Above 70%** of completed reattempts result in delivery. Track scheduled attempts still awaiting a courier outcome separately. |
| Resolution time | Median **under two hours** from failed attempt to verified TMS action, including confirmed returns. Show open case ages alongside the median. |

**Week one.** Review wrong bookings, opt-outs, stalled writes and handoffs by brand and language daily. Divide verified reschedules, corrections and prepaid switches by contacted NDRs, counting each case once. Label this a provisional rescue rate. Report total operating spend per provisional rescue and explain any result above ₹10.

**Decisions for ops.** Confirm which shipments make up the 31% baseline and when courier outcomes mature. Trial one reminder at 30 minutes and handoff at 60 minutes after first contact, subject to desk capacity.
