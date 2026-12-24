import { languages, names, opener, say, type Language, type Reason } from './copy'
import type { Choice, Draft } from './agent'

export const actions = ['reattempt', 'address', 'payment-mode', 'rto'] as const
export const tones = ['standard', 'warm', 'formal'] as const
export type Settings = {
  tone: (typeof tones)[number]
  actions: Choice['kind'][]
  languages: Language[]
}
export type Policy = Settings & { brand: string; revision: number }
export const examples = ['Mango Lane', 'Northstar Home'] as const

export function baseline(brand = ''): Policy {
  const policy: Policy = {
    brand,
    revision: 0,
    tone: 'standard',
    actions: [...actions],
    languages: [...languages],
  }
  if (brand === examples[0]) policy.tone = 'warm'
  if (brand === examples[1]) {
    policy.tone = 'formal'
    policy.languages = ['en', 'hi']
    policy.actions = ['reattempt', 'address']
  }
  return policy
}

export function validSettings(value: unknown): value is Settings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const v = value as Settings
  const subset = (a: unknown, options: readonly string[]) =>
    Array.isArray(a) &&
    a.length > 0 &&
    a.length <= options.length &&
    new Set(a).size === a.length &&
    a.every((k) => options.includes(k))
  return (
    Object.keys(v).sort().join(',') === 'actions,languages,tone' &&
    tones.includes(v.tone) &&
    subset(v.actions, actions) &&
    subset(v.languages, languages)
  )
}

export function permitted(p: Policy, kind: Draft['kind'] | 'opt-out') {
  if (kind === 'opt-out') return true
  return p.actions.includes(
    kind === 'partial' ? 'reattempt' : kind === 'collect' ? 'address' : kind,
  )
}
export function preferred(p: Policy, lang: Language) {
  return p.languages.includes(lang) ? lang : p.languages[0]
}

const copy = {
  warm: [
    'Hi! Happy to help.',
    'Hi! Hum madad ke liye hain.',
    'नमस्ते! हम आपकी मदद के लिए हैं।',
    'வணக்கம்! உங்களுக்கு உதவத் தயாராக இருக்கிறோம்.',
  ],
  formal: ['Delivery notice.', 'Delivery ki soochna.', 'डिलीवरी की सूचना।', 'டெலிவரி அறிவிப்பு.'],
  thanks: ['Thanks for your help!', 'Shukriya!', 'आपकी मदद के लिए धन्यवाद!', 'உங்கள் உதவிக்கு நன்றி!'],
  receipt: ['Delivery update.', 'Delivery update.', 'डिलीवरी की जानकारी।', 'டெலிவரி தகவல்.'],
  options: ['Available options', 'Aapke options', 'उपलब्ध विकल्प', 'கிடைக்கும் விருப்பங்கள்'],
  blocked: [
    'That option is unavailable for this brand.',
    'Is brand ke liye ye option nahi hai.',
    'इस ब्रांड के लिए यह विकल्प उपलब्ध नहीं है।',
    'இந்த பிராண்டுக்கு அந்த விருப்பம் கிடைக்கவில்லை.',
  ],
  policy: [
    'I can’t offer refunds, discounts or free delivery.',
    'Refund, discount ya free delivery nahi de sakte.',
    'रिफ़ंड, छूट या मुफ़्त डिलीवरी देना संभव नहीं है।',
    'பணம் திரும்ப வழங்கவோ, தள்ளுபடி அல்லது இலவச டெலிவரி வழங்கவோ முடியாது.',
  ],
  languages: [
    'You can reply in',
    'In languages mein reply karein',
    'इन भाषाओं में जवाब दें',
    'இந்த மொழிகளில் பதிலளிக்கலாம்',
  ],
  reattempt: ['reschedule', 'dobara delivery', 'दोबारा डिलीवरी', 'மீண்டும் டெலிவரி'],
  address: ['correct the address', 'pata badalna', 'पता बदलना', 'முகவரி மாற்றம்'],
  'payment-mode': ['pay online', 'online payment', 'ऑनलाइन भुगतान', 'ஆன்லைன் கட்டணம்'],
  rto: ['return the parcel', 'parcel wapas', 'पार्सल वापसी', 'பார்சல் திருப்புதல்'],
  CUSTOMER_NOT_REACHABLE: [
    'We missed you.',
    'Aapse baat nahi ho paayi.',
    'आपसे संपर्क नहीं हुआ।',
    'உங்களைத் தொடர்புகொள்ள முடியவில்லை.',
  ],
  FUTURE_DELIVERY_REQUESTED: [
    'You asked for a later delivery.',
    'Aapne baad mein delivery maangi thi.',
    'आपने बाद में डिलीवरी माँगी थी।',
    'பிறகு டெலிவரி கேட்டீர்கள்.',
  ],
  ADDRESS_ISSUE: [
    'We couldn’t find your address.',
    'Pata nahi mila.',
    'आपका पता नहीं मिला।',
    'உங்கள் முகவரி கிடைக்கவில்லை.',
  ],
  COD_NOT_READY: [
    'Cash was unavailable at delivery.',
    'Delivery ke waqt cash nahi tha.',
    'डिलीवरी के समय नकद नहीं था।',
    'டெலிவரியின் போது பணம் தயாராக இல்லை.',
  ],
  CUSTOMER_REFUSED: [
    'The courier reported a refusal.',
    'Courier ne refusal bataya.',
    'कूरियर ने डिलीवरी से इनकार दर्ज किया।',
    'பார்சல் மறுக்கப்பட்டதாகப் பதிவு செய்யப்பட்டது.',
  ],
}
const word = (lang: Language, k: keyof typeof copy) => copy[k][languages.indexOf(lang)]
export function options(p: Policy, lang: Language, reason?: Reason | 'blocked' | 'policy') {
  const items = p.actions.map((k) => word(lang, k)).join(' · ')
  return (reason ? word(lang, reason) + ' ' : '') + word(lang, 'options') + ' — ' + items + '.'
}
export function languageHelp(p: Policy, lang: Language) {
  return (
    word(lang, 'languages') +
    ' — ' +
    p.languages.map((l) => names[languages.indexOf(l)]).join(', ') +
    '.'
  )
}
export function greeting(p: Policy, lang: Language, reason: Reason, missing = false) {
  const needs: Record<Reason, Settings['actions']> = {
    CUSTOMER_NOT_REACHABLE: ['reattempt'],
    FUTURE_DELIVERY_REQUESTED: ['reattempt'],
    ADDRESS_ISSUE: ['address'],
    COD_NOT_READY: ['payment-mode', 'reattempt'],
    CUSTOMER_REFUSED: ['rto', 'reattempt'],
  }
  const text = needs[reason]?.every((k) => permitted(p, k))
    ? opener(reason, lang)
    : options(p, lang, reason)
  const intro = p.tone === 'standard' ? '' : word(lang, p.tone) + ' '
  const help = missing
    ? ' ' + (p.languages.length === languages.length ? say('en', 'select') : languageHelp(p, lang))
    : ''
  return intro + text + help
}
export function receipt(p: Policy, lang: Language, text: string) {
  if (p.tone === 'warm') return text + ' ' + word(lang, 'thanks')
  return p.tone === 'formal' ? word(lang, 'receipt') + ' ' + text : text
}
