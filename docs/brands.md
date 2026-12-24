# G2 · Per-brand settings

[Customer chat](https://dellivery-ndr-rescue-e06q.onrender.com) · [Operations desk](https://dellivery-ndr-rescue-e06q.onrender.com/ops)

## Compare two brands in one minute

Choose **Cash unavailable** in the chat. Change **Demo brand** before sending a message. These two fictional profiles make the same incident easy to compare.

| Original profile | Tone | Reply languages | Enabled changes |
|---|---|---|---|
| Mango Lane | Warm | English, Hinglish, Hindi, Tamil | Reschedule, address, prepaid link, return |
| Northstar Home | Formal | English, Hindi | Reschedule, address |

1. Select **Mango Lane**. Notice the greeting and select **Pay online**. The assistant asks for confirmation. Leave it unconfirmed.
2. Select **New chat** and choose **Northstar Home**. The language list narrows and the online payment offer disappears. Type `pay online`. The assistant explains the restriction and lists available changes. No payment request reaches the TMS.
3. Open the desk and search for the chat code. Check the effective brand, tone, allowed changes and policy version on the timeline. The original sandbox brand remains visible separately for a preview.

The public selector only chooses between the two examples for a newly generated demo. The sandbox creates the underlying synthetic shipment and assigns its own brand. **Use TMS brand** leaves the shipment mapping unchanged. Polling and the evaluation API use the actual report brand and tenant. A request body cannot override their policy.

## Publish or restore settings

Sign in with a private operator code and open **Brand settings**. On an empty installation, start one chat first to initialize the demo tenant.

1. Choose one of the examples or a brand received from the demo TMS. Set the tone to standard, warm or formal. These styles change the opening and verified receipt. Safety responses use fixed wording.
2. Select at least one action and one language. The fallback language applies when a preferred or detected language is unavailable. An explicit request for a disabled language shows the supported languages. STOP remains available regardless of language.
3. Try different reasons and languages in the preview. **Publish** saves a new version. Operators see the applied version in the shipment timeline. Existing conversations keep their original rules, including proposals awaiting consent.
4. To undo a change, expand **Version history**, load an earlier revision or the original v0 and publish it as a new version. The editor shows the last ten versions plus v0. A concurrent edit triggers a conflict. Reload and review the new version before publishing.

## Enforcement and limits

- [Policy definitions](../lib/brand.ts) use fixed strings and enumerated choices. There are no editable prompts. Unconfigured brands inherit the standard four-action, four-language behavior. Do not assign the two fictional example names to production brands without reviewing their defaults.
- [Settings storage](../lib/brand-store.ts) scopes each revision to the tenant and exact brand. Publication records the desk identity and time. Both pilot desk identities can publish settings for their own demo tenant. A production rollout should separate administrative access and use immutable brand identifiers.
- [Conversation handling](../lib/chat.ts) freezes the selected settings at first contact. Changing settings cannot recall a pending proposal. Take over an affected case before changes that require immediate intervention. Conversations predating this feature retain standard behavior.
- [Decision rules](../lib/agent.ts) restrict prompts, data collection and proposals. Operators use the same proposal checks. The server checks actions again at enqueue and execution. Free-form operator replies receive intent and safety checks, with the usual limits of language classification.
- STOP, confirmation, serviceability checks, financial restrictions, tenant isolation, write verification and suppression are shared. Voice reminders use the effective chat language. The reminder schedule and telephone consent controls are independent of brand settings.

## Verify

Follow the [database setup](../README.md#initialize-a-development-database) and apply migrations. The new migration adds `ndr.brand_policies` and the nullable `brand_policy` snapshot on conversations. No new credentials are required.

```sh
node --env-file=.env --import tsx --test tests/brands.test.mjs
node --env-file=.env --import tsx --test tests/*.test.mjs
npm run typecheck
npm run build
```

The focused tests cover invalid settings, blocked actions and PIN lookups, fallback, concurrent publishing, tenant boundaries, operator restrictions, preserved consent and STOP. Use the private 300-case replay to check the unchanged baseline separately.
