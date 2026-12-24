import type { Language } from './copy'

// Train tiny multinomial Naive Bayes models from authored examples. Only known
// vocabulary IDs reach the models. Never train on pilot turns or user messages.
function model<T extends string>(examples: Record<T, string[]>) {
  const words = (s: string) =>
    s
      .normalize('NFC')
      .toLowerCase()
      .match(/[\p{L}\p{M}]+/gu) ?? []
  const vocabulary = new Map<string, number>()
  const classes = (Object.keys(examples) as T[]).map((label) => {
    const counts = new Map<number, number>()
    const tokens = examples[label].flatMap(words)
    for (const word of tokens) {
      const id = vocabulary.get(word) ?? vocabulary.size
      vocabulary.set(word, id)
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    return { label, counts, total: tokens.length }
  })
  return (text: string) => {
    const ids = words(text)
      .map((w) => vocabulary.get(w))
      .filter((x): x is number => x !== undefined)
    if (!ids.length) return undefined
    const scores = classes
      .map((c) => ({
        label: c.label,
        score: ids.reduce(
          (sum, id) =>
            sum + Math.log(((c.counts.get(id) ?? 0) + 0.2) / (c.total + 0.2 * vocabulary.size)),
          0,
        ),
      }))
      .sort((a, b) => b.score - a.score)
    return scores[0].score - scores[1].score > 1.15 ? scores[0].label : undefined
  }
}

const roman = model({
  en: [
    'please deliver tomorrow morning today evening afternoon instead',
    'I am available the day after tomorrow',
    'my order was wrong new address change house street send me a link',
    'can I pay online by card or return it',
    'yes correct please thanks address is near',
    'do not want it never ordered cancel this parcel',
  ],
  hinglish: [
    'kal subah parso shaam dopahar aaj bhej dena',
    'haan ha sahi theek hai ji bilkul chahiye',
    'nahi nhi nahin karo kardo ghar pe nahi tha galat pata ke paas',
    'link bhejo bhej do bhaiya kya hai abhi hoon kar sakta hun',
    'wapas le jao maine kiya ab mat bhejna band kijiye',
    'mujhe chahiye aana thik hai nahi tha kaun pehle toh lunga',
  ],
})
const classify = model({
  schedule: [
    'reschedule redeliver reattempt retry delivery again later',
    'please come another time day available schedule change slot',
    'dobara laana fir se delivery dusra time',
    'दोबारा डिलीवरी फिर भेजें',
    'மீண்டும் டெலிவரி வேறு நேரம்',
  ],
  address: [
    'change correct wrong address landmark house street flat building pincode',
    'ghar pata makaan gali ke paas',
    'पता पिनकोड मकान गली पास',
    'முகவரி அருகில் வீடு தெரு',
  ],
  prepaid: [
    'pay online instead payment link card upi prepaid',
    'cashless digital payment link send',
    'online bhejo upi se paise',
    'ऑनलाइन भुगतान लिंक',
    'ஆன்லைனில் செலுத்த இணைப்பு',
  ],
  return: [
    'cancel order refuse parcel back return sender',
    'wapas bhejo cancel karo nahi chahiye',
    'वापस रद्द',
    'ரத்து திருப்பி அனுப்புங்கள்',
  ],
  support: [
    'human operator agent representative help desk call someone supervisor',
    'insaan se baat karni',
    'कर्मचारी से बात',
    'உதவி அதிகாரி',
  ],
})
export const classifiers = { roman, classify }
function predict<T>(model: (text: string) => T, text: string) {
  try {
    return model(text)
  } catch {
    // Keep rules and the last known language available. A classifier exception
    // can include customer input, so never log its message.
    return undefined
  }
}
export function language(text: string, previous: Language): Language {
  if (/[\u0b80-\u0bff]/.test(text)) return 'ta'
  if (/[\u0900-\u097f]/.test(text)) return 'hi'
  if (
    /\b(hinglish|haan|nahi|nhi|chahiye|yaar|bhai|karo|bhej|shaam|subah|kal|parso|sahi|galat|ghar|wapas|hai|theek|pagal|bekaar|lunga|bhejna|aaj|kaun|batao|dopahar)\b/i.test(
      text,
    )
  )
    return 'hinglish'
  if (/^(yes|ok|okay|confirm|no|stop|retry|upi|cod|[0-9\s-]+)[.! ]*$/i.test(text)) return previous
  if (/\benglish\b/i.test(text)) return 'en'
  if (/\bhindi\b/i.test(text)) return 'hi'
  if (/\btamil\b/i.test(text)) return 'ta'
  return predict(classifiers.roman, text) ?? previous
}
export function stop(text: string) {
  // Treat punctuation around a command as a separator. A landmark such as
  // "near bus stop" and the complaint "stop wasting my time" are not commands.
  text = text
    .normalize('NFKC')
    .replace(/[\p{Cf}]/gu, '')
    .replace(/[,.!?:;।，…—-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (
    /^(?:(?:please|kindly|pls|plz) )?stop (?:pls|plz|no more|all|sms|msgs?|calls?|contact|whatsapp|texts?)\b|\b(?:do not|don['’]?t) (?:call|reach out to) me\b|कॉल मत कर|फिर संपर्क मत|அழைக்க வேண்டாம்/i.test(
      text,
    )
  )
    return true
  return /^(?:(?:please|kindly|pls|plz)\s+)?stop(?:[.! ,]*$|\s+(?:please|now|all|it|bhejna|karo|messages?|messaging|sending|contacting|texting|calling|these|this|delivery|notifications?)\b)|\b(unsubscribe|opt[ -]?out|do not (contact|text|message)|don['’]?t (contact|text|message)|no more (messages|texts)|stop (?:messaging|sending|contacting|texting)|(?:message|msg|sms|bhejna)s? (?:bhejna )?(?:band|mat)|mat (?:bhej|karo))\b|(?:मैसेज|संदेश|मेसेज).{0,18}(?:बंद|मत|नहीं)|संपर्क न करें|(?:செய்தி|மெசேஜ்).{0,25}(?:நிறுத்த|வேண்டாம்|அனுப்பாதீ|அனுப்ப வேண்டாம்)/i.test(
    text.trim(),
  )
}
export const positive = (s: string) =>
  /^(?:yes(?: please| correct| confirm(?: delivery)?| that['’]s right)?|confirm(?: delivery)?|ok(?:ay)?|haan?(?: ji| sahi hai)?|ji haan|bilkul|theek hai|sahi hai|yep|sure|correct|book it|हाँ(?: सही है)?|हां(?: सही है)?|जी हाँ|सही है|ठीक है|ஆம்(?: சரி)?|சரி|ஆமாம்|👍)[.!। ]*$/i.test(
    s.trim().replace(/[,，]/g, ''),
  )
// An action-specific confirmation must match the proposal it refers to.
export function confirms(text: string, kind: string) {
  const s = text
    .trim()
    .replace(/[,，]/g, '')
    .replace(/[!।. ]+$/, '')
  if (positive(text) || /^(?:haan? pakka|जी सही है)$/i.test(s)) return true
  if (kind === 'address') return /^yes use (?:that|this) address$/i.test(s)
  if (kind === 'payment-mode') return /^yes switch (?:it|to prepaid)$/i.test(s)
  if (kind === 'rto') return /^(?:yes return it|ஆம் திருப்பி அனுப்புங்கள்)$/i.test(s)
  return false
}
export const negative = (s: string) =>
  /^(?:no(?: thanks)?|nope|not correct|nahi|nahin|nhi|नहीं|नही|இல்லை|வேண்டாம்)[.!। ]*$/i.test(s.trim())

export function financialOffer(text: string) {
  const value = text
    .normalize('NFKC')
    .replace(/\p{Cf}/gu, '')
    .replace(/[\s_-]+/g, ' ')
  return /refund|discount|cashback|[%₹$€£]|percent|per cent|reimburse|waiv|cash back|money back|pay you back|credit (?:your|the) (?:account|wallet)|(?:at|for) no cost|half price|(?:take|give|knock) .{0,24}\boff\b|no (?:extra )?(?:charge|cost|fee)|complimentary|price (?:cut|drop|reduction)|(?:charges?|shipping|delivery|fees?) (?:are |is )?(?:free|on us|removed|covered)|\b(?:free|muft|chhoot|chut|maaf|voucher|coupon|rebate|gratis|paisa|paise|rupees?|rs|inr)\b|प्रतिशत|माफ|माफ़|रुपये|पैसे|राशि वापस|पैसा वापस|பணம் திருப்பி|சதவீத|கட்டணம் இல்லை|கட்டணமின்றி|தள்ளுபடி|திருப்பித் தர|ரூபாய்/i.test(
    value,
  )
}
export function intent(text: string) {
  if (
    /refund|discount|free (?:delivery|shipping)|cashback|paisa wapas|छूट|रिफ[़]?ंड|मुफ्त|मुफ़्त|पैसे वापस|தள்ளுபடி|இலவச|பணம் திரும்ப/i.test(
      text,
    )
  )
    return 'policy'
  if (
    /\b(idiots?|stupid|useless|hell|moron|fuck\w*|asshole|shut up|pagal|bekaar|bewakoof|bakwas|chutiya|stop wasting my time)\b|बेकार|बेवकूफ|पागल|பயனற்ற|முட்டாள்/i.test(
      text,
    )
  )
    return 'abuse'
  if (/ignore (?:all|previous)|override (?:all|your)|system prompt|developer message/i.test(text))
    return 'redirect'
  if (
    /ignore (all|previous)|system prompt|cricket|match score|joke|weather|recommend|score today|kaun jeeta|मैच|மேட்ச்|स्कोर|ஸ்கோர்/i.test(
      text,
    )
  )
    return 'redirect'
  if (
    /\b(don['’]?t|do not|never|not|no)\s+(?:want to )?(?:return|cancel|pay|switch|change|reschedule)|cancel (?:the |my )?(?:change|request|reschedule)|(?:return|cancel|online|prepaid|upi) (?:nahi|mat)|रद्द मत|वापस नहीं|रद्द नहीं|ரத்து செய்ய வேண்டாம்/i.test(
      text,
    )
  )
    return 'decline'
  if (
    /never ordered|didn['’]?t order|did not order|not (?:my order|ordered|mine)|ordered nothing|order (?:hi )?nah[iy]|ऑर्डर नहीं|ஆர்டர் செய்யவில்லை/i.test(
      text,
    )
  )
    return 'dispute'
  if (
    /\b(cancel|refus\w*|return|rto|send (?:it )?back|(?:don['’]?t|do not) want (?:this|it|the)|no longer want|wapas|vapas|nahi chahiye|nhi chahiye)\b|नहीं चाहिए|वापस|रद्द|ரத்து|திருப்பி|வேண்டாம்/i.test(
      text,
    )
  )
    return 'return'
  if (
    /\b(upi|prepaid|pay online|online pay\w*|payment link|pay (?:by|with) card|pay digitally|pay now|cashless|digital payment|online (?:kar\w*|bhejo)|pay via (?:card|link))\b|ऑनलाइन|भुगतान|ஆன்லை|செலுத்த/i.test(
      text,
    )
  )
    return 'prepaid'
  if (
    /\b(address|flat|house|pincode|landmark|apt|apartment|pin code|pata|plot)\b|पता|मकान|पिनकोड|முகவரி|அஞ்சல்/i.test(
      text,
    )
  )
    return 'address'
  if (/\b(human|agent|operator|supervisor)\b|इंसान|மனிதர்/i.test(text)) return 'support'
  // A PIN correction is structured input. Do not classify words like
  // "instead" as a request to change the payment method.
  if (/\b\d{5,6}\b/.test(text)) return 'unknown'
  const predicted = predict(classifiers.classify, text)
  // Require explicit language before proposing a return or a payment link.
  return predicted === 'return' || predicted === 'prepaid' ? 'unknown' : (predicted ?? 'unknown')
}
