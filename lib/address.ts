export type Address = { line1: string; landmark: string; city: string; pincode: string }
export type AddressDraft = Partial<Address> & { awaiting?: keyof Address | 'lookup' }
const clean = (s: string) => s.replace(/^[,.\s:;-]+|[,\s.;।-]+$/g, '').trim()
const linePattern =
  /(?:\b(?:flat|unit|house|plot|door|apt|apartment|building|floor|block|shop|street|road|lane|sector|nagar|gali|tower)\b|मकान|गली|घर|வீடு|தெரு|வீட்டு|\d)/i
const pinPattern = /(?<!\d)\d{6}(?!\d)/g
const pinLabel =
  /(?:\bpin(?:\s*code)?(?:\s+is)?\b|पिन\s*कोड|पिन|பின்கோடு|அஞ்சல் குறியீடு)\s*[:=-]?\s*/gi
export function parseAddress(
  raw: string,
  previous: AddressDraft = {},
  city?: string,
): AddressDraft {
  const { awaiting, ...fields } = previous
  const draft: AddressDraft = { city, ...fields }
  let s = raw
    .normalize('NFC')
    .trim()
    .replace(/[\n;]+/g, ', ')
  const pins = s.match(pinPattern) ?? []
  const malformed =
    /(?:\bpin(?:\s*code)?|पिन\s*कोड|பின்கோடு)\s*[:=-]?\s*\d+\s*[.।,]*$|(?:^|,)\s*\d{4,5}\s*[.।,]*$/i
  if (pins.length === 1) draft.pincode = pins[0]
  else if (pins.length > 1 || malformed.test(s)) {
    delete draft.pincode
    s = s.replace(malformed, '')
  }
  s = s.replace(pinPattern, '').replace(pinLabel, '').trim()
  if (awaiting === 'lookup' && /^(retry|again|yes|हाँ|ஆம்|haan)$/i.test(s)) return draft
  // Remove conversation preambles before parsing only the new address components.
  s = s
    .replace(/^use\s+(?=(?:unit|flat|house|plot|door|block|apartment|building)\b)/i, '')
    .replace(/^.*?(?:wrong|missing|galat hai|missing tha|गलत है|தவறு)[.।!]\s*/i, '')
    .replace(
      /^(?:it is|(?:my |the )?(?:correct |full |new |updated )?address(?: is)?|deliver (?:to|at)|pata|पता|முகவரி)\s*[:=-]?\s+/i,
      '',
    )
  const cityMatch = s.match(
    /(?:^|[, ]+)(?:city|शहर|நகரம்)\s*[:=-]?\s+(?!(?:near|opposite|landmark)\b)([^,]+?)(?=,|$|\s+(?:near|opposite|landmark)\b)/i,
  )
  if (cityMatch) {
    draft.city = clean(cityMatch[1])
    s = s.replace(cityMatch[0], '')
  }
  const before = s.match(
    /(?:^|[,\s]+)(?:near(?:by)?|landmark(?: is)?|opposite|पास में|लैंडमार्क|அடையாளம்)\s*[:=-]?\s+([^,]+)/i,
  )
  const after = s.match(/(?:^|,)\s*([^,]+?)\s+(?:ke paas|ke pass|के पास|அருகில்)/i)
  const marker = before ?? after
  if (marker) {
    const landmark = clean(marker[1])
    if (landmark) draft.landmark = landmark
    s = s.replace(marker[0], ',')
  }
  s = clean(s)
  const parts = s
    .split(/\s*,\s*/)
    .map(clean)
    .filter(Boolean)
  if (parts.length > 1 && draft.city && parts.at(-1)?.toLowerCase() === draft.city.toLowerCase())
    parts.pop()
  if (parts.length > 1 && !marker && draft.city && parts.at(-1)?.toLowerCase() === 'india')
    parts.pop()
  s = parts.join(', ')
  if (
    !s ||
    /^(sorry|sorry hai|மன்னிக்கவும்|माफ़ कीजिए|yes|retry|again|hai|correct|the correct|is|new|please|instead)$/i.test(
      s,
    )
  )
    return draft
  if (awaiting === 'city' && !cityMatch && !pins.length && !linePattern.test(s)) draft.city = s
  else if (awaiting === 'landmark' && !marker && !pins.length && !/\d/.test(s)) draft.landmark = s
  else if ((linePattern.test(s) || awaiting === 'line1') && !/^\d{5,}$/.test(s)) {
    const partial = draft.line1
    draft.line1 =
      partial && awaiting === 'line1' && (!/\d/.test(partial) || !/\d/.test(s))
        ? partial + ', ' + s
        : s
  }
  return draft
}
export function missingAddress(a: AddressDraft): keyof Address | undefined {
  if (
    !a.line1 ||
    !/\d/.test(a.line1) ||
    !/[\p{L}]/u.test(
      a.line1.replace(/\b(house|flat|no|unit|plot|number|apt|door|floor|block)\b/gi, ''),
    ) ||
    a.line1.length < 5
  )
    return 'line1'
  if (!a.landmark?.trim()) return 'landmark'
  if (!a.city?.trim()) return 'city'
  if (!a.pincode || !/^\d{6}$/.test(a.pincode)) return 'pincode'
}
