import type { Proposal, Slot } from './tms'

export function day(offset=0, now=Date.now()) {
  return new Date(now+19800000+offset*86400000).toISOString().slice(0,10)
}
export function allowed(date:string, now=Date.now()) {
  return [0,1,2,3].some(i=>day(i,now)===date) && new Date(date).getUTCDay()!==0
}
export function label(date:string) {
  return new Date(date).toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'})
}
export const opening = "We missed you on our last delivery attempt. Which day and time would work for another try?"
export const confirm = (s:string) => /^(?:yes(?: please| correct| that’s right)?|confirm(?: delivery)?|ok(?:ay)?|haan(?: sahi hai)?|yep|sure|correct|book it)[.! ,]*$/i.test(s.replace(/,/g,''))
export function propose(text:string, previous:Partial<Proposal>={}, now=Date.now()) {
  const value = text.toLowerCase()
  const explicit = value.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0]
  let date = explicit ?? (/day after tomorrow|\bparso\b/.test(value) ? day(2,now)
    : /\b(tomorrow|kal)\b/.test(value) ? day(1,now)
    : /\b(today|aaj)\b/.test(value) ? day(0,now) : undefined)
  const weekday = value.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/)?.[1]
  if (!date && weekday) date = [0,1,2,3,4,5,6].map(i=>day(i,now)).find(d=>label(d).toLowerCase().startsWith(weekday))
  const slots = value.match(/\b(morning|afternoon|evening|subah|dopahar|shaam)\b/g) ?? []
  const slot = ({subah:'morning',dopahar:'afternoon',shaam:'evening'} as Record<string,Slot>)[slots[0]??''] ?? (slots[0] as Slot | undefined)
  if (slots.length>1 || /\b(not|don't|cannot|can't|cancel|no)\b/.test(value))
    return {proposal:{},reply:'Let’s choose again. Which day and time work for you?'}
  if (!date && !slot) return {proposal:{},reply:'Please choose a day and a time, for example “tomorrow morning”.'}
  const p = {date:date || previous.date,slot:slot || previous.slot}
  if (p.date && !allowed(p.date,now))
    return {proposal:{slot:p.slot},reply:'That day is unavailable. Please choose today or one of the next three days, excluding Sundays.'}
  if (!p.date) return {proposal:p,reply:'Which day would you like? We deliver today through the next three days, except Sundays.'}
  if (!p.slot) return {proposal:p,reply:'Would you prefer morning, afternoon or evening?'}
  return {proposal:p,reply:`Please confirm your delivery for ${label(p.date)}, ${p.slot} (IST). Is that right?`,ready:true}
}
