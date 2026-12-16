import { useEffect, useRef, useState } from 'react'
import { Mic, Volume2, Square, SkipForward, RotateCcw } from 'lucide-react'
import { tr, lang, speechLanguageCode, dictationLanguageCode } from '../lib/language'
import { API_BASE } from '../lib/api'
import phrases from '../lib/voice.json'
import { useToast } from './Toast'
type Key = keyof typeof phrases
export type Piece = Key | number
const index = { en: 0, hi: 1, mr: 2 }[lang]
const phrase = (p: Piece) => (typeof p === 'number' ? String(p) : phrases[p][index])
let stop: undefined | (() => void)

export function silence() {
  stop?.()
  stop = undefined
  window.speechSynthesis?.cancel()
}

function apiMessage(body: any, fallback: string) {
  return typeof body?.detail === 'string' ? body.detail : body?.message || fallback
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
  const [active, setActive] = useState(false)
  const player = useRef<HTMLAudioElement | null>(null)
  const { show } = useToast()
  const text = spoken || parts.map(phrase).join(' ')

  async function play() {
    if (active) {
      silence()
      setActive(false)
      return
    }
    silence()
    setActive(true)
    let done = false
    const finish = () => {
      if (done) return
      done = true
      if (stop === cancel) stop = undefined
      player.current = null
      setActive(false)
    }
    const cancel = () => {
      player.current?.pause()
      if (player.current) player.current.currentTime = 0
      finish()
    }
    stop = cancel
    try {
      const response = await fetch(`${API_BASE}/public/voice/speak`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.slice(0, 1800),
          source_language_code: `${lang}-IN`,
          target_language_code: speechLanguageCode(),
        }),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(apiMessage(body, 'The read-aloud service is unavailable.'))
      if (done) return
      const audio = new Audio(`data:${body.content_type || 'audio/wav'};base64,${body.audio_base64}`)
      player.current = audio
      audio.onended = finish
      audio.onerror = () => {
        finish()
        show('Audio could not be played', 'Check the device volume and try again.', 'error')
      }
      await audio.play()
    } catch (error: any) {
      if (done) return
      const selectedCode = speechLanguageCode()
      const sameLanguage = selectedCode.split('-')[0] === lang
      const browser = window.speechSynthesis
      const voices = browser?.getVoices?.() || []
      const voice = sameLanguage
        ? voices.find((item) => item.lang.toLowerCase().startsWith(selectedCode.split('-')[0]))
        : undefined
      if (voice && browser) {
        const utterance = new SpeechSynthesisUtterance(text)
        utterance.voice = voice
        utterance.lang = voice.lang
        utterance.rate = 0.92
        utterance.onend = finish
        utterance.onerror = finish
        browser.speak(utterance)
      } else {
        finish()
        show(
          'Read-aloud needs the speech key',
          'Add SARVAM_API_KEY to the backend to enable natural regional-language audio.',
          'info',
        )
      }
    }
  }

  useEffect(() => {
    if (auto) void play()
  }, [text])
  useEffect(
    () => () => {
      if (stop) silence()
    },
    [],
  )
  return (
    <button type="button" className="listen" title={text} onClick={() => void play()}>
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
  const zeroes = [0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0660, 0x06f0]
  return Array.from(s, (char) => {
    const point = char.codePointAt(0)!
    const zero = zeroes.find((candidate) => point >= candidate && point <= candidate + 9)
    return zero === undefined ? char : String(point - zero)
  }).join('')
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
export function Dictate({
  receive,
  label = 'Voice input',
  translateToEnglish = false,
}: {
  receive: (value: string) => void
  label?: string
  translateToEnglish?: boolean
}) {
  const [active, setActive] = useState(false)
  const recorder = useRef<MediaRecorder | null>(null)
  const recognition = useRef<Recognition | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const maxDuration = useRef<number | undefined>(undefined)
  const generation = useRef(0)
  const { show } = useToast()

  function clearRecording() {
    if (maxDuration.current !== undefined) window.clearTimeout(maxDuration.current)
    maxDuration.current = undefined
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
    recorder.current = null
    setActive(false)
  }

  function browserRecognition() {
    const browser = window as Window & {
      SpeechRecognition?: new () => Recognition
      webkitSpeechRecognition?: new () => Recognition
    }
    const Service = browser.SpeechRecognition || browser.webkitSpeechRecognition
    if (!Service || !window.isSecureContext) {
      show('Voice input unavailable', 'Use the keyboard or open the app over HTTPS in a supported browser.', 'info')
      return
    }
    try {
      const r = new Service()
      recognition.current = r
      r.lang = dictationLanguageCode()
      r.continuous = false
      r.interimResults = false
      const id = ++generation.current
      setActive(true)
      r.onresult = (e) => {
        if (generation.current !== id) return
        const heard = e.results[0]?.[0]?.transcript?.trim()
        recognition.current = null
        setActive(false)
        if (heard) receive(heard)
        else show('Try speaking again', 'You can also type.', 'info')
      }
      r.onerror = (e) => {
        if (generation.current !== id) return
        recognition.current = null
        setActive(false)
        show(
          e.error === 'not-allowed' || e.error === 'service-not-allowed'
            ? 'Microphone access denied'
            : 'Voice input unavailable',
          'You can also type.',
          'info',
        )
      }
      r.onend = () => {
        if (generation.current === id) {
          recognition.current = null
          setActive(false)
        }
      }
      r.start()
    } catch {
      setActive(false)
      show('Voice input unavailable', 'You can also type.', 'info')
    }
  }

  async function transcribe(blob: Blob, id: number) {
    const form = new FormData()
    const extension = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm'
    form.append('file', blob, `poshansetu-speech.${extension}`)
    form.append('language_code', dictationLanguageCode())
    form.append('translate_to_english', String(translateToEnglish))
    try {
      const response = await fetch(`${API_BASE}/public/voice/transcribe`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(180_000),
      })
      const body = await response.json().catch(() => ({}))
      if (id !== generation.current) return
      if (!response.ok) throw new Error(apiMessage(body, 'Speech recognition failed.'))
      const transcript = String(body.transcript || '').trim()
      if (!transcript) throw new Error('No speech was detected. Please try again.')
      receive(transcript)
    } catch (error: any) {
      if (id !== generation.current) return
      show('Could not transcribe speech', error.message || 'Please try again or type the value.', 'error')
    }
  }

  async function start() {
    if (recorder.current?.state === 'recording') {
      recorder.current.stop()
      return
    }
    if (active) {
      generation.current++
      recognition.current?.abort()
      recognition.current = null
      setActive(false)
      return
    }
    silence()
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined' ||
      !window.isSecureContext
    ) {
      browserRecognition()
      return
    }
    const id = ++generation.current
    setActive(true)
    try {
      // A key check lets devices without server-side speech configured use their
      // built-in recognizer instead of recording audio that cannot be processed.
      let status: any = {}
      try {
        const statusResponse = await fetch(`${API_BASE}/public/voice/status`, {
          signal: AbortSignal.timeout(8000),
        })
        status = await statusResponse.json().catch(() => ({}))
      } catch {
        // The native recognizer remains a useful fallback when the API is unreachable.
      }
      if (id !== generation.current) return
      if (!status.configured) {
        setActive(false)
        browserRecognition()
        return
      }
      const input = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      if (id !== generation.current) {
        input.getTracks().forEach((track) => track.stop())
        return
      }
      stream.current = input
      chunks.current = []
      const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t))
      const media = new MediaRecorder(input, mime ? { mimeType: mime } : undefined)
      recorder.current = media
      media.ondataavailable = (event) => {
        if (event.data.size) chunks.current.push(event.data)
      }
      media.onerror = () => {
        clearRecording()
        show('Microphone recording failed', 'Check microphone permissions and try again.', 'error')
      }
      media.onstop = () => {
        const blob = new Blob(chunks.current, { type: media.mimeType || 'audio/webm' })
        clearRecording()
        if (blob.size > 512) void transcribe(blob, id)
        else show('No speech was recorded', 'Hold the microphone closer and try again.', 'info')
      }
      media.start(250)
      setActive(true)
      maxDuration.current = window.setTimeout(() => {
        if (media.state === 'recording') media.stop()
      }, 28000)
    } catch (error: any) {
      if (id !== generation.current) return
      clearRecording()
      show(
        error?.name === 'NotAllowedError' ? 'Microphone access denied' : 'Could not start the microphone',
        'Allow microphone access, then try again. You can also type.',
        'info',
      )
    }
  }

  useEffect(
    () => () => {
      generation.current++
      if (maxDuration.current !== undefined) window.clearTimeout(maxDuration.current)
      recorder.current?.stop()
      recognition.current?.abort()
      stream.current?.getTracks().forEach((track) => track.stop())
    },
    [],
  )

  return (
    <button type="button" className="listen mic" aria-pressed={active} onClick={() => void start()}>
      {active ? <Square size={14} /> : <Mic size={16} />}
      {tr(active ? 'Stop and transcribe' : label)}
    </button>
  )
}
