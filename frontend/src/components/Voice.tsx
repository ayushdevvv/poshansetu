import { useEffect, useState, useRef } from 'react'
import { Mic, Volume2, Square, SkipForward, RotateCcw } from 'lucide-react'
import { tr, lang } from '../lib/language'
import phrases from '../lib/voice.json'
import clips from '../lib/clips.json'
import { useToast } from './Toast'
type Key = keyof typeof phrases
export type Piece = Key | number
const index = { en: 0, hi: 1, mr: 2 }[lang]
const phrase = (p: Piece) => (typeof p === 'number' ? String(p) : phrases[p][index])
let context: AudioContext | undefined, buffer: AudioBuffer | undefined, stop: undefined | (() => void)
export function silence() {
  stop?.()
}
async function audio() {
  if (!context) context = new AudioContext()
  await context.resume()
  if (!buffer)
    buffer = await context.decodeAudioData(await (await fetch('/audio/' + lang + '.mp3')).arrayBuffer())
  return { ctx: context, buffer }
}
export function Listen({
  parts,
  label = 'Listen',
  auto = false,
  spoken,
}: {
  parts: Piece[]
  label?: string
  auto?: boolean
  spoken?: string
}) {
  const handle = useRef<(() => void) | null>(null)
  const [active, setActive] = useState(false)
  const { show } = useToast()
  const text = spoken || parts.map(phrase).join(' ')
  async function play() {
    silence()
    if (active) return
    setActive(true)
    let cancelled = false
    const nodes: AudioBufferSourceNode[] = []
    function finish() {
      if (cancelled) return
      cancelled = true
      stop = undefined
      setActive(false)
    }
    handle.current = stop = () => {
      finish()
      window.speechSynthesis?.cancel()
      nodes.forEach((n) => n.stop())
    }
    async function bundled() {
      if (cancelled) return
      try {
        const { ctx, buffer } = await audio()
        if (cancelled) return
        let t = ctx.currentTime + 0.02
        const marks: Record<string, number[]> = clips[lang]
        for (const part of parts) {
          const keys =
            typeof part === 'number' && (part > 50 || !Number.isInteger(part))
              ? String(part)
                  .split('')
                  .map((k) => (k === '.' ? 'point' : k))
              : [String(part)]
          for (const key of keys) {
            const [start, duration] = marks[key]
            const node = ctx.createBufferSource()
            node.buffer = buffer
            node.connect(ctx.destination)
            node.start(t, start, duration)
            nodes.push(node)
            t += duration + 0.06
          }
        }
        nodes[nodes.length - 1].onended = finish
      } catch {
        if (!cancelled) {
          finish()
          show('Audio unavailable', 'Read the instructions on screen.', 'info')
        }
      }
    }
    const voice = window.speechSynthesis
      ?.getVoices()
      .find((v) => v.localService && v.lang.toLowerCase().startsWith(lang))
    if (!voice) {
      await bundled()
      return
    }
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = voice
    utterance.lang = voice.lang
    utterance.rate = 0.95
    utterance.onend = finish
    utterance.onerror = () => void bundled()
    window.speechSynthesis.speak(utterance)
  }
  useEffect(() => {
    if (auto) void play()
  }, [text])
  useEffect(
    () => () => {
      if (stop && stop === handle.current) silence()
    },
    [],
  )
  return (
    <button type="button" className="listen" title={text} onClick={play}>
      {active ? <Square size={14} /> : <Volume2 size={16} />}
      {tr(active ? 'Stop' : label)}
    </button>
  )
}
export function Briefing({ tasks, refs, due }: { tasks: number; refs: number; due: number }) {
  return (
    <div className="briefing">
      <div>
        <strong>{tr('Daily briefing')}</strong>
        <p>
          {tr('Pending tasks')} · {tasks}　{tr('Open referrals')} · {refs}　{tr('Due by today')} · {due}
        </p>
      </div>
      <Listen label="Play briefing" parts={['brief', 'tasks', tasks, 'refs', refs, 'due', due]} />
    </div>
  )
}
const steps: Key[] = ['date', 'weight', 'height', 'confirm']
export function Guide() {
  const [step, setStep] = useState(-1)
  if (step < 0)
    return (
      <button type="button" className="listen" onClick={() => setStep(0)}>
        <Volume2 size={16} />
        {tr('Guide me')}
      </button>
    )
  const key = steps[step]
  return (
    <div className="guide">
      <strong>
        {step + 1} / 4 · {tr('Measurement guide')}
      </strong>
      <p aria-live="polite">{phrase(key)}</p>
      <div className="care-line">
        <Listen key={step} auto label="Replay" parts={[key]} />
        <button
          className="listen"
          type="button"
          onClick={() => {
            silence()
            setStep(step === 3 ? 0 : step + 1)
          }}
        >
          {step === 3 ? <RotateCcw size={14} /> : <SkipForward size={14} />}
          {tr(step === 3 ? 'Start again' : 'Next step')}
        </button>
      </div>
    </div>
  )
}

// IDs are always read character by character so that leading zeroes are retained.
export function spell(value: string): Piece[] {
  return Array.from(value.toUpperCase()).flatMap<Piece>((c) =>
    /\d/.test(c) ? [+c] : /[A-Z]/.test(c) ? [('letter' + c) as Key] : c === '-' ? ['dash'] : [],
  )
}
export function sayDate(value: string): Piece[] {
  const [year, month, day] = value.slice(0, 10).split('-')
  return [Number(day), Number(month), ...spell(year)]
}
export function latinDigits(s: string) {
  return s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 2406))
}
export function spokenNumber(s: string) {
  const value = latinDigits(s)
    .toLowerCase()
    .replace(/\s*(point|दशमलव|दशांश|पॉइंट|पॉइंट्|[.,])\s*(?=\d)/g, '.')
  return value.match(
    /^\s*(\d+(?:\.\d+)?)\s*(?:kg|cm|kilograms?|centimet(?:re|er)s?|किलो|किलोग्राम|किलोग्रॅम|सेमी|सेंटीमीटर)?[.]?\s*$/u,
  )?.[1]
}
type Recognition = {
  lang: string
  interimResults: boolean
  continuous: boolean
  onend: () => void
  onerror: (e: { error: string }) => void
  onresult: (e: { results: { transcript: string }[][] }) => void
  start: () => void
  abort: () => void
}
let warned = false
export function Dictate({
  receive,
  label = 'Voice input',
}: {
  receive: (value: string) => void
  label?: string
}) {
  const [active, setActive] = useState(false)
  const current = useRef<Recognition | null>(null)
  const { show } = useToast()
  function cancel() {
    const r = current.current
    current.current = null
    r?.abort()
    setActive(false)
    if (stop === cancelRef.current) stop = undefined
  }
  const cancelRef = useRef(cancel)
  useEffect(() => () => cancelRef.current(), [])
  function start() {
    if (current.current) {
      cancel()
      return
    }
    silence()
    const browser = window as Window & {
      SpeechRecognition?: new () => Recognition
      webkitSpeechRecognition?: new () => Recognition
    }
    const Service = browser.SpeechRecognition || browser.webkitSpeechRecognition
    if (!Service || !window.isSecureContext) {
      show('Voice input unavailable', 'Use the keyboard or a supported browser over HTTPS.', 'info')
      return
    }
    if (
      !warned &&
      !window.confirm(
        tr(
          'Your browser may send speech to its voice service. Use only reference codes and avoid personal details. Continue?',
        ),
      )
    )
      return
    warned = true
    try {
      const r = new Service()
      r.lang = lang + '-IN'
      r.continuous = false
      r.interimResults = false
      current.current = r
      stop = cancelRef.current
      setActive(true)
      r.onresult = (e) => {
        if (current.current !== r) return
        const heard = e.results[0]?.[0]?.transcript?.trim()
        cancel()
        if (heard) receive(heard)
        else show('Try speaking again', 'You can also type.', 'info')
      }
      r.onerror = (e) => {
        if (current.current !== r) return
        cancel()
        show(
          e.error === 'not-allowed' || e.error === 'service-not-allowed'
            ? 'Microphone access denied'
            : 'Voice input unavailable',
          'You can also type.',
          'info',
        )
      }
      r.onend = () => {
        if (current.current === r) {
          cancel()
          show('Try speaking again', 'You can also type.', 'info')
        }
      }
      r.start()
    } catch {
      cancel()
      show('Voice input unavailable', 'You can also type.', 'info')
    }
  }
  return (
    <button type="button" className="listen mic" aria-pressed={active} onClick={start}>
      {active ? <Square size={14} /> : <Mic size={16} />}
      {tr(active ? 'Listening · Stop' : label)}
    </button>
  )
}
