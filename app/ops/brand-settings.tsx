'use client'

import { useRef, useState } from 'react'
import { Building2, X, ShieldCheck } from 'lucide-react'
import {
  actions,
  baseline,
  examples,
  greeting,
  preferred,
  tones,
  type Policy,
  type Settings,
} from '../../lib/brand'
import { languages, names, reasons, type Language, type Reason } from '../../lib/copy'

type Data = {
  brands: string[]
  policy: Policy
  history: { revision: number; settings: Settings; editor: string; published_at: string }[]
}
type Props = {
  request: (action: string, body?: object) => Promise<Data>
  label: (value: string) => string
  active?: string
}
const errors: Record<string, string> = {
  brand_no_tenant: 'Start a demo chat first to initialize the desk.',
  brand_changed: 'Another operator published a newer version. Reload before editing.',
  invalid_settings: 'Choose a tone, at least one action and at least one language.',
  login_required: 'Your session expired. Sign in again.',
}
function settings(p: Settings): Settings {
  return { tone: p.tone, actions: p.actions, languages: p.languages }
}
function toggle<T>(items: T[], value: T) {
  return items.includes(value) ? items.filter((v) => v !== value) : [...items, value]
}
export default function BrandSettings({ request, label, active }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [data, show] = useState<Data>()
  const [draft, edit] = useState<Settings>(settings(baseline()))
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [note, notify] = useState('')
  const [reason, select] = useState<Reason>('COD_NOT_READY')
  const [lang, speak] = useState<Language>('en')
  const valid = !!draft.languages.length && !!draft.actions.length
  const changed = data && JSON.stringify(draft) !== JSON.stringify(settings(data.policy))
  async function load(brand?: string, publish = false) {
    if (busy) return
    fail('')
    notify('')
    wait(true)
    try {
      const result = publish
        ? await request('publishBrand', { brand, revision: data?.policy.revision, settings: draft })
        : await request('brands', { brand })
      show(result)
      edit(settings(result.policy))
      if (publish) notify('Published v' + result.policy.revision + ' for new chats.')
    } catch (e) {
      fail(errors[(e as Error).message] ?? 'Could not load or save settings. Reload and try again.')
    } finally {
      wait(false)
    }
  }
  const brand = data?.policy.brand
  const previewLang = valid ? preferred({ ...baseline(), ...draft }, lang) : 'en'
  return (
    <>
      <button
        className="brand-launch"
        disabled={busy}
        onClick={() => {
          ref.current?.showModal()
          show(undefined)
          void load(active)
        }}
      >
        <Building2 size={15} />
        Brand settings
      </button>
      <dialog className="brand-dialog" aria-labelledby="brand-heading" ref={ref}>
        <div className="brand-top">
          <div>
            <div className="op-kicker">OPERATIONS DESK</div>
            <h2 id="brand-heading">Brand settings</h2>
          </div>
          <button aria-label="Close settings" onClick={() => ref.current?.close()}>
            <X size={17} />
          </button>
        </div>
        {error && (
          <div role="alert">
            {error} <button onClick={() => load(brand)}>Reload settings</button>
          </div>
        )}
        {!data && busy && <p>Loading settings…</p>}
        {data && (
          <>
            <div className="brand-controls">
              <label>
                Brand
                <select
                  disabled={busy || !!changed}
                  value={brand}
                  onChange={(e) => load(e.target.value)}
                >
                  {data.brands.map((v) => (
                    <option key={v} value={v}>
                      {v}
                      {examples.some((x) => x === v) ? ' (demo)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Tone
                <select
                  disabled={busy}
                  value={draft.tone}
                  onChange={(e) => {
                    notify('')
                    edit({ ...draft, tone: e.target.value as Settings['tone'] })
                  }}
                >
                  {tones.map((v) => (
                    <option key={v} value={v}>
                      {label(v)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <fieldset disabled={busy}>
              <legend>Allowed actions</legend>
              {actions.map((a) => (
                <label key={a}>
                  <input
                    type="checkbox"
                    checked={draft.actions.includes(a)}
                    onChange={() => {
                      notify('')
                      edit({ ...draft, actions: toggle(draft.actions, a) })
                    }}
                  />
                  {label(a)}
                </label>
              ))}
            </fieldset>
            <fieldset disabled={busy}>
              <legend>Reply languages</legend>
              {languages.map((l, i) => (
                <label key={l}>
                  <input
                    type="checkbox"
                    checked={draft.languages.includes(l)}
                    onChange={() => {
                      notify('')
                      edit({ ...draft, languages: toggle(draft.languages, l) })
                    }}
                  />
                  {names[i]}
                </label>
              ))}
            </fieldset>
            {valid ? (
              <>
                <label className="brand-fallback">
                  Fallback language
                  <select
                    disabled={busy}
                    value={draft.languages[0]}
                    onChange={(e) => {
                      notify('')
                      const v = e.target.value as Language
                      edit({ ...draft, languages: [v, ...draft.languages.filter((l) => l !== v)] })
                    }}
                  >
                    {draft.languages.map((l) => (
                      <option key={l} value={l}>
                        {label(l)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="brand-preview">
                  <div>
                    <b>Opening message</b>
                    <select
                      aria-label="Preview reason"
                      value={reason}
                      onChange={(e) => select(e.target.value as Reason)}
                    >
                      {reasons.map((r) => (
                        <option key={r} value={r}>
                          {label(r)}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Preview language"
                      value={previewLang}
                      onChange={(e) => speak(e.target.value as Language)}
                    >
                      {draft.languages.map((l) => (
                        <option key={l} value={l}>
                          {label(l)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p>{greeting({ ...data.policy, ...draft }, previewLang, reason)}</p>
                </div>
              </>
            ) : (
              <div role="alert">{errors.invalid_settings}</div>
            )}
            <div className="brand-safe">
              <ShieldCheck size={17} />
              STOP, financial restrictions and customer confirmation always apply.
            </div>
            <details className="brand-history" key={brand}>
              <summary>Version history · v{data.policy.revision}</summary>
              {data.history.map((h) => (
                <div key={h.revision}>
                  <span>
                    v{h.revision} · {h.editor} ·{' '}
                    {new Date(h.published_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}{' '}
                    IST
                  </span>
                  <button
                    disabled={busy}
                    onClick={() => {
                      notify('')
                      edit(settings(h.settings))
                    }}
                  >
                    Load v{h.revision}
                  </button>
                </div>
              ))}
              <div>
                <span>v0 · Original settings</span>
                <button
                  disabled={busy}
                  onClick={() => {
                    notify('')
                    edit(settings(baseline(brand)))
                  }}
                >
                  Load v0
                </button>
              </div>
            </details>
            <div className="brand-bottom">
              <span role="status">
                {note ||
                  (changed
                    ? 'Publish or discard to switch brands.'
                    : 'Changes apply to new chats only.')}
              </span>
              {changed && (
                <button
                  disabled={busy}
                  onClick={() => {
                    edit(settings(data.policy))
                    notify('')
                  }}
                >
                  Discard
                </button>
              )}
              <button
                className="op-primary"
                disabled={busy || !changed || !valid}
                onClick={() => load(brand, true)}
              >
                Publish
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  )
}
