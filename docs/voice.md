# Outbound voice reminders

## Try the free demo

1. Open [customer chat](https://dellivery-ndr-rescue-e06q.onrender.com) and choose English, Hinglish, Hindi or Tamil. Select **Try a voice reminder** on a new conversation. Keep the tab open without replying.
2. After roughly 12–30 seconds the worker offers one incoming browser call. Answer to hear an automated delivery reminder. If your browser blocks playback, select the play button. You can decline, end the call or send **STOP**. The browser requires no microphone or telephone number.
3. Reply in chat to resolve the delivery. Answering the call gives no authority to change a shipment. An unanswered call expires after 40 seconds. Further silence leads to review at the original handoff deadline.
4. Find the chat code in the [operations desk](https://dellivery-ndr-rescue-e06q.onrender.com/ops). Check the shipment timeline for the call channel and outcome. Try a fresh chat with a reply before the call or an operator takeover. Neither should ring.

The browser demo uses accelerated timing and the site's own chat channel. It requires an open page and a running worker. The short vibration sound depends on browser autoplay permissions. It is possible to miss a call while the tab is closed. The reminder is a recording with localized captions. It directs the customer back to chat. Speech recognition and two-way conversation are outside this feature.

## Optional telephone pilot

The [Twilio adapter](../lib/voice.ts) initiates a real outbound phone call for a silent, opted-in customer. **Phone dialing is disabled on the public demo.** It requires a voice-capable account, caller number, permitted destination, explicit consent for this shipment and a separate provider budget. See [Twilio's Calls API](https://www.twilio.com/docs/voice/api/call-resource) and [Play instructions](https://www.twilio.com/docs/voice/twiml/play).

Use a dedicated deployment with a stable `APP_SECRET`, a private `TMS_API_KEY` matching the dedicated demo tenant, `POLL_DEMO=true` and a running worker. Set these server-side settings before the worker first ingests the designated report. Never put them in the client, repository or chat.

| Setting | Value |
|---|---|
| `ENABLE_PHONE_CALLS` | Set to `true` only when dialing is authorized. Leave false for routine testing. |
| `VOICE_CONSENTED_AWB` | One preapproved shipment reference. Other shipments keep their normal chat reminder. |
| `VOICE_CONSENTED_TO` | One consented international number with a leading plus sign. It must match the TMS phone for a regular report. |
| `VOICE_SANDBOX_TEST` | Normally false. On a generated sandbox report with a shared placeholder, explicitly set true to route only that AWB to your separately consented test handset. Never enter the placeholder as a recipient. |
| `VOICE_PUBLIC_ORIGIN` | Trusted public HTTPS origin serving this app's `/voice/*.mp3` files, without a trailing slash. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Provider credentials and authorized outgoing number. Keep these in server secrets. |

Use a new, isolated pilot report. Verify consent, local contact hours, the allowed destination and provider charges before activating. To disable new phone calls, switch `ENABLE_PHONE_CALLS` off. For calls already sent, check the provider console as well. Existing chats keep their original reminder selection.

## Delivery and failure handling

- Normal chat and evaluator sessions retain one text reminder at minute 30 and handoff at minute 60 by default. Only trusted poller intake can enroll a telephone call. A client can opt into an in-browser reminder but cannot set a phone number.
- The [timer worker](../lib/chat.ts) serializes by customer, checks ownership, replies and opt-outs, and consumes the reminder job transactionally. A call replaces the text reminder. The primary key permits one call per conversation. A reply, STOP, takeover or late handoff cancels pending outreach.
- The phone path rechecks the current shipment before dialing. It commits the dispatch decision before making a single provider POST. An ambiguous result is marked unknown. The worker never retries a dial. Check the provider and contact history before intervening. A crash between reservation and submission can lose that attempt.
- Provider references are encrypted. The worker checks status by reference. STOP requests cancellation of an active known call. A provider may already have connected the call, and a missing reference prevents remote cancellation. Completion is a provider status, never proof of customer identity, successful listening or a rescue.
- Only the enrolled destination, caller number and generic audio instructions go to the provider. The MP3 files contain no shipment details. The four recordings and brief vibration effect were produced with Sound. Have native speakers review pronunciation before a production rollout.
- Voice costs are excluded from the [original replay estimate](evaluation.md). For a paid pilot include all billed call attempts, phone rental and provider fees in the numerator.

## Verification

Run with a local disposable database after [setup](../README.md#initialize-a-development-database). These tests use fake phone and transport endpoints. They do not place real calls.

```sh
node --env-file=.env --import tsx --test tests/phase3.test.mjs tests/voice.test.mjs
```

Verify concurrent ticks, single answer, declined and missed calls, early replies, takeover, STOP, upstream suppression, lost provider responses and isolation from the evaluation routes. Recheck a real device with consent and a configured account before claiming carrier delivery.
