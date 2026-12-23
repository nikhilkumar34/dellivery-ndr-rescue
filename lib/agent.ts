import { dateText, opener, say, type Language, type Phrase, type Reason } from './copy'
import { type Address, type AddressDraft, missingAddress, parseAddress } from './address'
import { intent, positive, negative, confirms } from './intent'
import { allowed, propose, mentionsTime } from './schedule'
import type { Proposal } from './tms'

export type Choice =
  | { kind: 'reattempt'; data: Proposal }
  | { kind: 'address'; data: Address }
  | { kind: 'payment-mode'; data: { mode: 'prepaid' } }
  | { kind: 'rto'; data: { reason: string } }
export type Draft =
  Choice | { kind: 'partial'; data: Partial<Proposal> } | { kind: 'collect'; data: AddressDraft }
export type Context = {
  lang: Language
  reason: Reason
  city?: string
  draft?: Draft
  ready: boolean
}
export type Decision = {
  text: string
  draft?: Draft
  write?: Choice
  terminal?: 'abuse' | 'support'
  tag: string
}
type Coverage = (pin: string) => Promise<boolean>

export function summary(lang: Language, c: Choice, done = false) {
  const t = (k: Phrase, ...args: string[]) => say(lang, k, ...args)
  switch (c.kind) {
    case 'reattempt':
      return t(done ? 'booked' : 'slot', dateText(c.data.date, lang), t(c.data.slot))
    case 'address':
      return done
        ? t('updated')
        : t('address', c.data.line1, c.data.landmark, c.data.city, c.data.pincode)
    case 'payment-mode':
      return t(done ? 'link' : 'prepaid')
    case 'rto':
      return t(done ? 'returned' : 'rto')
  }
}
export function complete(d?: Draft): d is Choice {
  return !!d && d.kind !== 'partial' && d.kind !== 'collect'
}

export async function decide(
  c: Context,
  text: string,
  coverage: Coverage,
  now = Date.now(),
): Promise<Decision> {
  const { lang, reason, draft } = c
  const ask = (key: Phrase, d?: Draft): Decision => ({ text: say(lang, key), tag: key, draft: d })
  const offer = (choice: Choice): Decision => ({
    text: summary(lang, choice),
    draft: choice,
    tag: 'proposal',
  })
  const cancel: Choice = { kind: 'rto', data: { reason: 'Customer confirmed return to sender' } }
  const cash: Choice = { kind: 'payment-mode', data: { mode: 'prepaid' } }
  const scheduling = () => ask('FUTURE_DELIVERY_REQUESTED', { kind: 'partial', data: {} })
  const addressing = draft?.kind === 'address' || draft?.kind === 'collect'
  const previous = addressing ? draft.data : {}
  const address = async (data: AddressDraft, confirming = false): Promise<Decision> => {
    const askFor = (key: Phrase, awaiting: AddressDraft['awaiting']) =>
      ask(key, { kind: 'collect', data: { ...data, awaiting } })
    const missing = missingAddress(data)
    if (missing) return askFor(missing, missing)
    const { line1, landmark, city, pincode } = data as Address
    try {
      if (!(await coverage(pincode))) {
        return ask('badPin', {
          kind: 'collect',
          data: { line1, landmark, city, awaiting: 'pincode' },
        })
      }
    } catch {
      return askFor('pinDown', 'lookup')
    }
    const choice: Choice = { kind: 'address', data: { line1, landmark, city, pincode } }
    return confirming ? { write: choice, text: '', tag: 'confirmed' } : offer(choice)
  }
  if (positive(text) || (c.ready && complete(draft) && confirms(text, draft.kind))) {
    if (c.ready && complete(draft)) {
      if (draft.kind === 'address') return address(draft.data, true)
      if (draft.kind === 'reattempt' && !allowed(draft.data.date, now)) return ask('invalidDate')
      return { write: draft, text: '', tag: 'confirmed' }
    }
    if (addressing) return address(previous)
    if (reason === 'CUSTOMER_REFUSED') return scheduling()
    if (reason === 'COD_NOT_READY') return offer(cash)
    if (reason === 'ADDRESS_ISSUE') return ask('ADDRESS_ISSUE')
    return scheduling()
  }
  if (negative(text)) {
    if (c.ready) return ask('redirect')
    if (reason === 'CUSTOMER_REFUSED' && !draft) return offer(cancel)
    return ask('redirect')
  }
  if (/^(english|हिंदी|हिन्दी|tamil|தமிழ்|hindi|hinglish)$/i.test(text)) {
    if (c.ready && complete(draft)) return offer(draft)
    return { text: opener(reason, lang), draft, tag: 'language' }
  }
  if (
    addressing &&
    'awaiting' in previous &&
    previous.awaiting === 'lookup' &&
    /^(retry|again|दोबारा|மீண்டும்)$/i.test(text)
  )
    return address(previous)
  const action = intent(text)
  if (action === 'abuse') return { ...ask('abuse'), terminal: 'abuse' }
  if (action === 'policy' || action === 'redirect') return ask(action)
  if (action === 'support') return { ...ask('review'), terminal: 'support' }
  if (action === 'decline') return ask('redirect')
  const timed = mentionsTime(text)
  if (action === 'dispute' || action === 'return') return timed ? ask('redirect') : offer(cancel)
  if (action === 'address' && timed) return ask('redirect')
  if (
    /(?:morning|afternoon|evening|subah|shaam|dopahar|kal|parso)\s+(?:nahi|nhi|mat)\b|(?:कल|सुबह|शाम|दोपहर) (?:नहीं|मत)|(?:காலை|மாலை|நாளை) வேண்டாம்/i.test(
      text,
    )
  )
    return scheduling()
  if (addressing && !timed && /^(?:change|edit|incorrect|wrong|galat|बदलें|மாற்று)$/i.test(text))
    return ask('ADDRESS_ISSUE')
  if (action === 'prepaid' && !timed) return offer(cash)
  if (timed && action === 'prepaid') return ask('redirect')
  if (timed || action === 'schedule') {
    const old = draft?.kind === 'reattempt' || draft?.kind === 'partial' ? draft.data : {}
    if (!timed) return scheduling()
    const result = propose(text, old, now)
    if (result.ready) return offer({ kind: 'reattempt', data: result.proposal as Proposal })
    const pending: Draft = { kind: 'partial', data: result.proposal }
    if (result.reply.includes('unavailable') || result.reply.includes('three days.'))
      return ask('invalidDate', pending)
    if (!Object.keys(result.proposal).length) return scheduling()
    return ask('date' in result.proposal && result.proposal.date ? 'askSlot' : 'askDay', pending)
  }
  if (action === 'address' || addressing || reason === 'ADDRESS_ISSUE' || /\b\d{6}\b/.test(text)) {
    const parsed = parseAddress(text, previous, c.city)
    if (!addressing && !parsed.line1 && !parsed.pincode && !parsed.landmark)
      return ask('ADDRESS_ISSUE', { kind: 'collect', data: { city: c.city } })
    return address(parsed)
  }
  if (reason === 'CUSTOMER_REFUSED' && /want it|want the order|chahiye|चाहिए|வேண்டும்/i.test(text))
    return scheduling()
  return ask('redirect')
}
