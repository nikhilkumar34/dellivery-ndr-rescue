'use client'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCheck,
  Clock3,
  LockKeyhole,
  Moon,
  Package,
  PhoneCall,
  RotateCcw,
  Send,
  Sun,
  Sunrise,
  Truck,
} from 'lucide-react'
import {
  languages,
  names,
  reasons,
  say,
  type Language,
  type Reason,
  type Phrase,
} from '../lib/copy'
import VoiceReminder from './voice-reminder'
import { baseline, examples, greeting, permitted, preferred, type Policy } from '../lib/brand'
type Line = { text: string; mine?: boolean; desk?: boolean }
import { day, slotAvailable } from '../lib/schedule'
type Props = { initialNow: number }
const titles = [
  'We missed you',
  'Later delivery',
  'Address issue',
  'Cash unavailable',
  'Order refused',
]
const periods = [
  ['morning', Sunrise],
  ['afternoon', Sun],
  ['evening', Moon],
] as const
export default function Chat({ initialNow }: Props) {
  const [now, setNow] = useState(initialNow)
  const today = day(0, now)
  const dates = [0, 1, 2, 3]
    .map((offset) => day(offset, now))
    .filter((d) => periods.some(([name]) => slotAvailable(d, name, now)))
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    refresh()
    const timer = setInterval(refresh, 1000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  const [reason, setReason] = useState<Reason>(reasons[0])
  const [lang, setLang] = useState<Language>('en')
  const [preview, setPreview] = useState('')
  const [profiles, setProfiles] = useState<Policy[]>(examples.map(baseline))
  const [pinned, pin] = useState<Policy | null>(null)
  const policy = pinned ?? profiles.find((p) => p.brand === preview) ?? baseline()
  const can = (action: Policy['actions'][number]) => permitted(policy, action)
  const [state, setState] = useState('open')
  const [kind, setKind] = useState('')
  const [selectedDate, setDate] = useState(dates.find((d) => d !== today) ?? dates[0])
  const [selectedSlot, setSlot] = useState<(typeof periods)[number][0]>('morning')
  const date = dates.includes(selectedDate) ? selectedDate : dates[0]
  const availablePeriods = periods.filter(([name]) => slotAvailable(date, name, now))
  const slot = availablePeriods.some(([name]) => name === selectedSlot)
    ? selectedSlot
    : availablePeriods[0]?.[0]
  const [input, setInput] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [id, setId] = useState('')
  const [voice, setVoice] = useState('')
  const [human, setHuman] = useState(false)
  const [syncError, setSyncError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState('')
  const [changing, setChanging] = useState(false)
  const history = useRef<HTMLDivElement>(null)
  const t = (key: Phrase) => say(lang, key)
  const done = state === 'done'
  const closed = done || state === 'stopped'
  const confirming = state === 'confirm'
  const schedule =
    can('reattempt') &&
    (kind === 'partial' || kind === 'reattempt' || (!kind && reasons.indexOf(reason) < 2))
  const historyLines: Line[] = lines.length ? lines : [{ text: greeting(policy, lang, reason) }]
  const calendar = lang === 'hi' ? 'hi-IN' : lang === 'ta' ? 'ta-IN' : 'en-IN'
  const interactive = !busy && !closed && !retry
  useEffect(() => {
    const el = history.current
    if (el) el.scrollTop = lines.length ? el.scrollHeight : 0
  }, [lines.length, busy, changing, retry])
  useEffect(() => {
    const selected = location.hash.match(/^#chat=([0-9a-f-]{36})$/i)?.[1]
    if (selected) setId(selected)
  }, [])
  useEffect(() => {
    if (id) return
    const controller = new AbortController()
    fetch('/api/chat/brands', { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) return
        const items: Policy[] = await r.json()
        if (controller.signal.aborted) return
        setProfiles(items)
        const active = items.find((p) => p.brand === preview)
        if (active) setLang((l) => preferred(active, l))
      })
      .catch(() => {})
    return () => controller.abort()
  }, [id, preview])
  useEffect(() => {
    if (!id || busy || closed) return
    let live = true
    let timer: ReturnType<typeof setTimeout>
    async function sync() {
      try {
        const res = await fetch('/api/chat/history', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id }),
        })
        if (!res.ok) throw Error()
        const { ui, messages } = await res.json()
        if (!live) return
        setLines(
          messages.map((m: { text: string; actor: string }) => ({
            text: m.text,
            mine: m.actor === 'customer',
            desk: m.actor.startsWith('Desk '),
          })),
        )
        setHuman(ui.human)
        pin(ui.policy)
        setVoice(ui.voice ?? '')
        setState(ui.state)
        setReason(ui.reason)
        setKind(ui.kind ?? '')
        setLang(ui.locale)
        setSyncError(false)
      } catch {
        if (live) setSyncError(true)
      }
      if (live) timer = setTimeout(sync, 3000)
    }
    void sync()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [id, busy, closed])
  function reset(next: Reason) {
    window.history.replaceState(null, '', location.pathname)
    setHuman(false)
    setSyncError(false)
    setReason(next)
    setLines([])
    setState('open')
    setId('')
    pin(null)
    setVoice('')
    setKind('')
    setChanging(false)
    setRetry('')
    setInput('')
  }
  async function send(text: string, begin = false, call = false) {
    if ((!text.trim() && !begin) || busy || (closed && !(done && text === 'STOP'))) return
    setBusy(true)
    setVoice('')
    setRetry('')
    setInput('')
    setChanging(false)
    const post = async (path: string, body: object) => {
      const res = await fetch('/api/chat' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw Error()
      return res.json()
    }
    try {
      let current = id
      if (!current) {
        const data = await post('', { reason, language: lang, voice: call, preview })
        current = data.conversation_id
        setId(current)
        setLines(data.messages)
        pin(data.ui.policy)
        setLang(data.ui.locale)
        setState(data.ui.state)
        setVoice(data.ui.voice ?? '')
        if (begin) return
        if (!data.messages.length || data.ui.state !== 'open') {
          setState(data.ui.state)
          return
        }
      }
      const { messages, ui } = await post('/' + current, { text })
      pin(ui.policy)
      setState(ui.state)
      setHuman(ui.human)
      setVoice(ui.voice ?? '')
      setLang(ui.locale)
      setKind(ui.kind ?? '')
      setLines((prev) => [...prev, { text, mine: true }, ...messages])
    } catch {
      if (begin) setSyncError(true)
      else setRetry(text)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main>
      <nav>
        <div className="bar">
          <div className="brand">
            <Package strokeWidth={2.5} />
            dellivery<span>.</span>
          </div>
          <div className="sandbox">
            <strong>
              <span />
              Sandbox demo
            </strong>
            <select
              aria-label="Demo scenario"
              title="Select a new demo shipment"
              disabled={busy}
              value={reason}
              onChange={(e) => reset(e.target.value as Reason)}
            >
              {reasons.map((r, i) => (
                <option key={r} value={r}>
                  {titles[i]}
                </option>
              ))}
            </select>
            <select
              aria-label="Chat language"
              disabled={busy || !!retry || human}
              value={lang}
              onChange={(e) => {
                const next = e.target.value as Language
                if (id && !closed) void send(names[languages.indexOf(next)])
                else {
                  if (closed) reset(reason)
                  setLang(next)
                }
              }}
            >
              {languages.map(
                (l, i) =>
                  policy.languages.includes(l) && (
                    <option key={l} value={l}>
                      {names[i]}
                    </option>
                  ),
              )}
            </select>
          </div>
        </div>
      </nav>
      <div className="workspace">
        <aside>
          <div className="scene" aria-hidden="true" />
          <div className="details">
            <div className="eyebrow">Shipment status</div>
            <h1>
              {done
                ? 'Chat complete'
                : state === 'review'
                  ? 'Under review'
                  : state === 'stopped'
                    ? 'Messages paused'
                    : titles[reasons.indexOf(reason)]}
            </h1>
            <p>
              {done
                ? 'Check the final reply for the outcome of this conversation.'
                : state === 'review'
                  ? 'The delivery desk will check this case.'
                  : state === 'stopped'
                    ? 'You’ve opted out of chat updates.'
                    : greeting(policy, preferred(policy, 'en'), reason)}
            </p>
            <ol>
              <li className="completed">
                <i>
                  <Check />
                </i>
                Out for delivery
              </li>
              <li className={done ? 'completed' : 'current'}>
                <i>{done ? <Check /> : <Truck />}</i>Delivery attempted
              </li>
              <li className={done ? 'completed' : ''}>
                <i>{done ? <Check /> : <Clock3 />}</i>
                {closed
                  ? 'Chat closed'
                  : confirming
                    ? 'Awaiting confirmation'
                    : 'Customer response'}
              </li>
            </ol>
            {!id && (
              <label className="brand-choice">
                Demo brand
                <select
                  value={preview}
                  disabled={busy}
                  onChange={(e) => {
                    const value = e.target.value
                    setPreview(value)
                    setLang(preferred(profiles.find((p) => p.brand === value) ?? baseline(), lang))
                    reset(reason)
                  }}
                >
                  <option value="">Use TMS brand</option>
                  {profiles.map((p) => (
                    <option key={p.brand} value={p.brand}>
                      {p.brand}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!!id && policy.brand && (
              <div className="case-brand">
                {policy.brand} · {policy.tone} · v{policy.revision}
              </div>
            )}
            {!id && (
              <>
                <button className="begin-demo" disabled={busy} onClick={() => send('', true)}>
                  Start without replying
                </button>
                <button
                  className="start-voice"
                  disabled={busy}
                  onClick={() => send('', true, true)}
                >
                  <PhoneCall size={16} /> Try a voice reminder
                </button>
                <small className="voice-hint">
                  One in-chat call after 12–30 seconds of silence.
                </small>
              </>
            )}
            {id && <small className="demo-info">Chat · {id.slice(-6).toUpperCase()}</small>}
            <a className="desk-access" href="/ops" target="_blank" rel="noreferrer">
              Operations desk <ArrowRight size={14} />
            </a>
          </div>
        </aside>
        <section className="chat">
          <header>
            <div className="avatar">
              <Package />
            </div>
            <div>
              <h2>
                Dellivery Support <BadgeCheck size={17} />
              </h2>
              <small>{human ? 'Delivery desk' : 'Delivery assistant'}</small>
            </div>
            <button
              type="button"
              className="reset"
              title="Start a fresh demo shipment"
              disabled={busy}
              onClick={() => reset(reason)}
            >
              <RotateCcw size={16} />
              New chat
            </button>
          </header>
          {id && voice && !closed && !human && (
            <VoiceReminder
              key={id}
              id={id}
              status={voice}
              language={lang}
              onStop={() => void send('STOP')}
              onChange={setVoice}
              busy={busy}
              setBusy={setBusy}
            />
          )}
          <div
            className="history"
            ref={history}
            aria-live="polite"
            lang={lang === 'hinglish' ? 'hi-Latn' : lang}
          >
            <div className="day">{t('today')}</div>
            {syncError && (
              <div className="bubble error">
                Couldn’t refresh this chat. Try again or start a new chat.
              </div>
            )}
            {historyLines.map((l, i) => (
              <div key={i} className={l.mine ? 'bubble mine' : 'bubble'}>
                {l.desk && <strong className="operator-label">Delivery desk</strong>}
                {l.text}
                {l.mine && <CheckCheck size={15} />}
              </div>
            ))}
            {busy && <div className="bubble loader">{t('sending')}</div>}
            {retry && (
              <div className="bubble error">
                We couldn’t verify that message. <button onClick={() => send(retry)}>Retry</button>
              </div>
            )}
            {!human && interactive && (!confirming || changing) && !schedule && (
              <div className="quick">
                {(reason === 'ADDRESS_ISSUE' || kind === 'collect') && can('address') ? (
                  <button onClick={() => send(t('addressExample'))}>{t('sample')}</button>
                ) : (
                  <>
                    {can('reattempt') && (
                      <button onClick={() => send(t('reschedule'))}>{t('reschedule')}</button>
                    )}
                    {reason === 'COD_NOT_READY' && can('payment-mode') ? (
                      <button onClick={() => send(t('online'))}>{t('online')}</button>
                    ) : (
                      can('rto') && (
                        <button onClick={() => send(t('returnOrder'))}>{t('returnOrder')}</button>
                      )
                    )}
                    {can('address') && policy.actions.length < 4 && (
                      <button onClick={() => send(t('addressExample'))}>{t('sample')}</button>
                    )}
                    {reason !== 'COD_NOT_READY' &&
                      can('payment-mode') &&
                      policy.actions.length < 4 && (
                        <button onClick={() => send(t('online'))}>{t('online')}</button>
                      )}
                  </>
                )}
              </div>
            )}
            {!human && interactive && (!confirming || changing) && schedule && (
              <div className="picker">
                <h3>{t('chooseDay')}</h3>
                <div className="choices">
                  {dates.map((d) => (
                    <button key={d} aria-pressed={date === d} onClick={() => setDate(d)}>
                      <span>
                        {d === today
                          ? t('today')
                          : new Date(d).toLocaleDateString(calendar, {
                              weekday: 'short',
                              timeZone: 'UTC',
                            })}
                      </span>
                      {new Date(d).toLocaleDateString(calendar, {
                        day: 'numeric',
                        month: 'short',
                        timeZone: 'UTC',
                      })}
                    </button>
                  ))}
                </div>
                <h3>
                  {t('chooseSlot')} <small>IST</small>
                </h3>
                <div className="choices times">
                  {availablePeriods.map(([name, Icon]) => (
                    <button key={name} aria-pressed={slot === name} onClick={() => setSlot(name)}>
                      <Icon size={19} />
                      {t(name)}
                    </button>
                  ))}
                </div>
                <button
                  className="primary"
                  disabled={!slot}
                  onClick={() => {
                    if (slot && slotAvailable(date, slot)) void send(date + ' ' + t(slot))
                    else setNow(Date.now())
                  }}
                >
                  {t('reviewTime')} <ArrowRight size={17} />
                </button>
              </div>
            )}
            {interactive && confirming && !changing && (
              <div className="actions">
                <button className="primary" onClick={() => send(t('yes'))}>
                  {t('yes')}
                </button>
                <button onClick={() => send(t('no'))}>{t('no')}</button>
                {!human && schedule && (
                  <button onClick={() => setChanging(true)}>{t('change')}</button>
                )}
              </div>
            )}
          </div>
          {closed ? (
            <footer>
              <CheckCheck />
              {t('done')}
              {done && (
                <button disabled={busy} onClick={() => void send('STOP')}>
                  {t('optOut')}
                </button>
              )}
            </footer>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void send(input)
              }}
            >
              <input
                aria-label="Message"
                placeholder={t('placeholder')}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                maxLength={1000}
                disabled={busy || !!retry}
              />
              <button disabled={!input.trim() || busy || !!retry} aria-label="Send message">
                <Send size={19} />
              </button>
            </form>
          )}
        </section>
        <div className="caption">
          <LockKeyhole size={13} />
          Test shipment only. Please don’t enter personal details.
        </div>
      </div>
    </main>
  )
}
