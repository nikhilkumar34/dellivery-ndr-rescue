import type { Proposal, Slot } from './tms'

export function day(offset = 0, now = Date.now()) {
  const istOffset = 330 * 60_000
  return new Date(now + istOffset + offset * 86_400_000).toISOString().slice(0, 10)
}
export function allowed(date: string, now = Date.now()) {
  return [0, 1, 2, 3].some((i) => day(i, now) === date) && new Date(date).getUTCDay() !== 0
}
// Pilot cutoffs in IST. The sandbox only defines slot names.
const slotEnd: Record<Slot, number> = { morning: 12, afternoon: 17, evening: 21 }
export function slotAvailable(date: string, slot: Slot, now = Date.now()) {
  if (!allowed(date, now) || !Object.hasOwn(slotEnd, slot)) return false
  return date !== day(0, now) || new Date(now + 330 * 60_000).getUTCHours() < slotEnd[slot]
}
export function label(date: string) {
  return new Date(date).toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
}
export function normalizeTime(text: string) {
  return text
    .toLowerCase()
    .replace(/अगले (?:हफ्ते|सप्ताह)|அடுத்த வாரம்|\bagle (?:hafte|week)\b/g, ' next week ')
    .replace(/நாளை\s*மறுநாள்|மறுநாள்|परसों|परसो|\bparson\b/g, ' day after tomorrow ')
    .replace(/आज|இன்று/g, ' today ')
    .replace(/कल|நாளை|\btmrw?\b/g, ' tomorrow ')
    .replace(/सुबह|காலை|\bsavere\b/g, ' morning ')
    .replace(/दोपहर|மதியம்|பிற்பகல்|\bdopehar\b/g, ' afternoon ')
    .replace(/शाम|மாலை|\bsham\b/g, ' evening ')
    .replace(/रविवार|ஞாயிறு|ஞாயிற்றுக்கிழமை/g, ' sunday ')
    .replace(/सोमवार|திங்கள்/g, ' monday ')
    .replace(/मंगलवार|செவ்வாய்/g, ' tuesday ')
    .replace(/बुधवार|புதன்/g, ' wednesday ')
    .replace(/गुरुवार|வியாழன்/g, ' thursday ')
    .replace(/शुक्रवार|வெள்ளி/g, ' friday ')
    .replace(/शनिवार|சனி/g, ' saturday ')
}
export function mentionsTime(text: string) {
  return /\b(next week|next month|yesterday|today|tomorrow|kal|aaj|parso|morning|afternoon|evening|subah|dopahar|shaam|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2})\b/.test(
    normalizeTime(text),
  )
}
export function propose(text: string, previous: Partial<Proposal> = {}, now = Date.now()) {
  const value = normalizeTime(text)
  if (
    /\b(next week|yesterday|next month|next sunday)\b/.test(value) ||
    (value.match(
      /\b(today|tomorrow|kal|aaj|parso|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2})\b/g,
    )?.length ?? 0) > 1
  )
    return { proposal: {}, reply: 'Please choose a date within the next three days.' }
  const explicit = value.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0]
  let date =
    explicit ??
    (/day after tomorrow|\bparso\b/.test(value)
      ? day(2, now)
      : /\b(tomorrow|kal)\b/.test(value)
        ? day(1, now)
        : /\b(today|aaj)\b/.test(value)
          ? day(0, now)
          : undefined)
  const weekday = value.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/)?.[1]
  // A typed or stale date-picker value must never silently roll to the next week.
  const calendarDate = value.match(
    /\b(\d{1,2}) (january|february|march|april|may|june|july|august|september|october|november|december)\b/,
  )?.[0]
  if (calendarDate && !date) {
    date = [0, 1, 2, 3]
      .map((i) => day(i, now))
      .find((d) =>
        label(d)
          .toLowerCase()
          .endsWith(' ' + calendarDate),
      )
    if (!date) return { proposal: {}, reply: 'Please choose a date within the next three days.' }
  }
  if (!date && weekday)
    date = [0, 1, 2, 3, 4, 5, 6]
      .map((i) => day(i, now))
      .find((d) => label(d).toLowerCase().startsWith(weekday))
  const slots = value.match(/\b(morning|afternoon|evening|subah|dopahar|shaam)\b/g) ?? []
  const slot =
    ({ subah: 'morning', dopahar: 'afternoon', shaam: 'evening' } as Record<string, Slot>)[
      slots[0] ?? ''
    ] ?? (slots[0] as Slot | undefined)
  if (slots.length > 1 || /\b(not|don't|cannot|can't|cancel|no)\b/.test(value))
    return { proposal: {}, reply: 'Let’s choose again. Which day and time work for you?' }
  if (!date && !slot)
    return {
      proposal: {},
      reply: 'Please choose a day and a time, for example “tomorrow morning”.',
    }
  const p = { date: date || previous.date, slot: slot || previous.slot }
  if (p.date && !allowed(p.date, now))
    return {
      proposal: { slot: p.slot },
      reply:
        'That day is unavailable. Please choose today or one of the next three days, excluding Sundays.',
    }
  if (!p.date)
    return {
      proposal: p,
      reply:
        'Which day would you like? We deliver today through the next three days, except Sundays.',
    }
  if (!p.slot) return { proposal: p, reply: 'Would you prefer morning, afternoon or evening?' }
  if (!slotAvailable(p.date, p.slot, now)) return { proposal: {}, reply: 'slotExpired' }
  return {
    proposal: p,
    reply: `Please confirm your delivery for ${label(p.date)}, ${p.slot} (IST). Is that right?`,
    ready: true,
  }
}
