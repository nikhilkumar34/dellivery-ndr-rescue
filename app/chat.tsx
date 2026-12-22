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
  RotateCcw,
  Send,
  Sun,
  Sunrise,
  Truck,
} from 'lucide-react'
import { label } from '../lib/schedule'

type Line = { text: string; mine?: boolean }
type Props = { dates: string[]; today: string; opening: string }
const periods = [
  ['Morning', Sunrise],
  ['Afternoon', Sun],
  ['Evening', Moon],
] as const

export default function Chat({ dates, today, opening }: Props) {
  const [date, setDate] = useState(dates.find((d) => d !== today) ?? dates[0])
  const [slot, setSlot] = useState('Morning')
  const [input, setInput] = useState('')
  const [lines, setLines] = useState<Line[]>([{ text: opening }])
  const [id, setId] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [retry, setRetry] = useState('')
  const [picking, setPicking] = useState(true)
  const history = useRef<HTMLDivElement>(null)
  const last = lines.at(-1)?.text ?? ''
  const done = last.startsWith('Confirmed!')
  const review = last.startsWith('We’re checking')
  const stopped = last.startsWith('You have opted')
  const closed = done || stopped || review
  const confirming = last.startsWith('Please confirm')
  useEffect(() => {
    const el = history.current
    if (el && lines.length > 1) el.scrollTop = el.scrollHeight
  }, [lines, busy, picking, err])

  async function send(text: string) {
    if (!text.trim() || busy || closed) return
    setBusy(true)
    setErr('')
    setInput('')
    setPicking(false)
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
        const data = await post('', {})
        current = data.conversation_id
        setId(current)
      }
      const { messages } = await post('/' + current, { text })
      setLines((prev) => [...prev, { text, mine: true }, ...messages])
      setPicking(messages.length > 0 && !messages[0].text.startsWith('Please confirm'))
    } catch {
      setErr('We couldn’t verify that message. Retry to check the same request.')
      setRetry(text)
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
            <span />
            Sandbox demo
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
                ? 'Delivery rescheduled'
                : review
                  ? 'Under review'
                  : stopped
                    ? 'Messages paused'
                    : 'We missed you'}
            </h1>
            <p>
              {done
                ? 'Your new delivery time is confirmed.'
                : review
                  ? 'The delivery desk will check this booking.'
                  : stopped
                    ? 'You’ve opted out of chat updates.'
                    : 'We couldn’t reach you on our last delivery attempt. Pick another time that works for you.'}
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
                {done ? 'New time confirmed' : 'Redelivery'}
              </li>
            </ol>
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
              <small>Delivery assistant</small>
            </div>
            <button
              type="button"
              className="reset"
              title="Start a fresh demo shipment"
              disabled={busy}
              onClick={() => location.reload()}
            >
              <RotateCcw size={16} />
              New chat
            </button>
          </header>
          <div className="history" ref={history} aria-live="polite">
            <div className="day">Today</div>
            {lines.map((l, i) => (
              <div key={i} className={l.mine ? 'bubble mine' : 'bubble'}>
                {l.text}
                {l.mine && <CheckCheck size={15} />}
              </div>
            ))}
            {busy && (
              <div className="bubble loader">
                {confirming ? 'Checking your booking…' : 'Checking your request…'}
              </div>
            )}
            {err && (
              <div className="bubble error">
                {err} <button onClick={() => send(retry)}>Retry</button>
              </div>
            )}
            {!busy && !closed && !err && picking && (
              <div className="picker">
                <h3>Choose a day</h3>
                <div className="choices">
                  {dates.map((d) => (
                    <button key={d} aria-pressed={date === d} onClick={() => setDate(d)}>
                      <span>{d === today ? 'Today' : label(d).slice(0, 3)}</span>
                      {new Date(d).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        timeZone: 'UTC',
                      })}
                    </button>
                  ))}
                </div>
                <h3>
                  Choose a time <small>IST</small>
                </h3>
                <div className="choices times">
                  {periods.map(([name, Icon]) => (
                    <button key={name} aria-pressed={slot === name} onClick={() => setSlot(name)}>
                      <Icon size={19} />
                      {name}
                    </button>
                  ))}
                </div>
                <button
                  className="primary"
                    onClick={() => send(label(date) + ' ' + slot.toLowerCase())}
                >
                  Review delivery time <ArrowRight size={17} />
                </button>
              </div>
            )}
            {!busy && !err && confirming && !picking && (
              <div className="actions">
                <button className="primary" onClick={() => send('Confirm delivery')}>
                  Confirm delivery
                </button>
                <button onClick={() => setPicking(true)}>Change time</button>
              </div>
            )}
          </div>
          {closed ? (
            <footer>
              {done ? (
                <>
                  <CheckCheck />
                  Booking verified
                </>
              ) : review ? (
                'Pending verification'
              ) : (
                'Chat closed'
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
                placeholder="Type a message…"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                maxLength={1000}
                disabled={busy || !!err}
              />
              <button disabled={!input.trim() || busy || !!err} aria-label="Send message">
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
