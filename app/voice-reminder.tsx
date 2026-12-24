'use client'

import { useEffect, useRef, useState } from 'react'
import { Phone, PhoneIncoming, PhoneOff, Volume2 } from 'lucide-react'
import { languages, type Language } from '../lib/copy'

const copy = {
  scheduled: [
    'Waiting for a reply',
    'Reply ka intezaar hai',
    'जवाब का इंतज़ार है',
    'பதிலுக்காகக் காத்திருக்கிறோம்',
  ],
  ringing: [
    'Incoming delivery call',
    'Delivery call aa rahi hai',
    'डिलीवरी कॉल आ रही है',
    'டெலிவரி அழைப்பு வருகிறது',
  ],
  answered: ['Automated reminder', 'Delivery reminder', 'डिलीवरी का रिमाइंडर', 'டெலிவரி நினைவூட்டல்'],
  missed: [
    'Missed delivery call',
    'Delivery call miss hui',
    'डिलीवरी कॉल छूट गई',
    'தவறிய டெலிவரி அழைப்பு',
  ],
  canceled: ['Call canceled', 'Call cancel ho gayi', 'कॉल रद्द हो गई', 'அழைப்பு ரத்து செய்யப்பட்டது'],
  declined: ['Call declined', 'Call decline ki', 'कॉल अस्वीकार की', 'அழைப்பு நிராகரிக்கப்பட்டது'],
  completed: ['Call ended', 'Call khatam hui', 'कॉल समाप्त हुई', 'அழைப்பு முடிந்தது'],
  failed: ['Audio unavailable', 'Audio nahi chal raha', 'ऑडियो उपलब्ध नहीं है', 'ஆடியோ கிடைக்கவில்லை'],
  answer: ['Answer', 'Uthayein', 'उठाएँ', 'ஏற்கவும்'],
  decline: ['Decline', 'Mana karein', 'अस्वीकार करें', 'மறுக்கவும்'],
  cancel: ['Cancel call', 'Call cancel karein', 'कॉल रद्द करें', 'ரத்து செய்'],
  end: ['End call', 'Call kaatein', 'कॉल काटें', 'முடிக்கவும்'],
  play: ['Play audio', 'Audio sunein', 'ऑडियो सुनें', 'ஆடியோ கேட்கவும்'],
  caption: [
    'Please reply in chat to arrange delivery. Type STOP to opt out.',
    'Delivery ke liye chat mein reply karein. Updates band karne ke liye STOP likhein.',
    'डिलीवरी के लिए चैट में जवाब दें। संदेश बंद करने के लिए STOP लिखें।',
    'டெலிவரிக்கு சாட்டில் பதிலளிக்கவும். தகவல்களை நிறுத்த STOP என எழுதவும்.',
  ],
}

type Props = {
  id: string
  status: string
  language: Language
  onStop: () => void
  onChange: (v: string) => void
  busy: boolean
  setBusy: (value: boolean) => void
}

export default function VoiceReminder({
  id,
  status,
  language,
  onStop,
  onChange,
  busy,
  setBusy,
}: Props) {
  const t = (key: keyof typeof copy) => copy[key][languages.indexOf(language)]
  const player = useRef<HTMLAudioElement>(null)
  const [blocked, setBlocked] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState(false)
  const ringing = status === 'ringing'
  const active = status === 'answered'
  const waiting = status === 'scheduled'
  useEffect(() => {
    if (!ringing || busy) return
    // Audible alerts are optional. Browsers can block playback until the user taps.
    const alert = new Audio('/voice/buzz.mp3')
    alert.volume = 0.55
    void alert.play().catch(() => {})
    return () => alert.pause()
  }, [ringing, busy])
  useEffect(() => {
    const audio = player.current
    return () => {
      audio?.pause()
    }
  }, [])
  useEffect(() => {
    if (!active) player.current?.pause()
  }, [active])

  async function play() {
    try {
      await player.current?.play()
      setBlocked(false)
    } catch {
      setUnavailable(!!player.current?.error)
      setBlocked(true)
    }
  }
  async function act(voiceAction: string) {
    if (busy) return
    setBusy(true)
    setError(false)
    if (active) player.current?.pause()
    try {
      const response = await fetch('/api/chat/' + id, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voiceAction }),
      })
      if (!response.ok) throw Error()
      const { ui } = await response.json()
      onChange(ui.voice || '')
      if (voiceAction === 'answer' && ui.voice === 'answered') void play()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={'voice-panel' + (ringing || active ? ' voice-live' : '')} role="status">
      <audio
        ref={player}
        preload="auto"
        src={'/voice/' + language + '.mp3'}
        onEnded={() => void act('end')}
      />
      <div className="voice-title">
        {ringing ? (
          <PhoneIncoming size={19} />
        ) : active ? (
          <Volume2 size={19} />
        ) : (
          <Phone size={15} />
        )}
        <strong>{t(status as keyof typeof copy)}</strong>
        {waiting && (
          <button disabled={busy} onClick={() => act('cancel')}>
            {t('cancel')}
          </button>
        )}
      </div>
      {active && <div className="voice-caption">{t('caption')}</div>}
      {(ringing || active) && (
        <div className="voice-buttons">
          {ringing && (
            <button disabled={busy} onClick={() => act('answer')}>
              <Phone size={15} />
              {t('answer')}
            </button>
          )}
          {active && blocked && (
            <button disabled={busy} onClick={() => (unavailable ? act('error') : play())}>
              {unavailable ? t('failed') : t('play')}
            </button>
          )}
          <button
            className="voice-decline"
            disabled={busy}
            onClick={() => act(ringing ? 'decline' : 'end')}
          >
            <PhoneOff size={15} />
            {t(ringing ? 'decline' : 'end')}
          </button>
          <button className="voice-stop" disabled={busy} onClick={onStop}>
            STOP
          </button>
        </div>
      )}
      {error && <small>Couldn’t update the call. Refresh this chat to check its status.</small>}
    </div>
  )
}
