import { useEffect, useState, useRef } from 'react'
import { Volume2, Square, SkipForward, RotateCcw } from 'lucide-react'
import { tr, lang } from '../lib/language'
import phrases from '../lib/voice.json'
import clips from '../lib/clips.json'
import { useToast } from './Toast'
type Key = keyof typeof phrases
type Piece = Key | number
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
}: {
  parts: Piece[]
  label?: string
  auto?: boolean
}) {
  const handle = useRef<(() => void) | null>(null)
  const [active, setActive] = useState(false)
  const { show } = useToast()
  const text = parts.map(phrase).join(' ')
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
          const keys = typeof part === 'number' && part > 50 ? String(part).split('') : [String(part)]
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
