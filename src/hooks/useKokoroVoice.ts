import { useCallback, useEffect, useRef, useState } from 'react'

export const VOICES = [
  ['af_heart', 'Heart (US female)'],
  ['af_bella', 'Bella (US female)'],
  ['am_adam', 'Adam (US male)'],
  ['am_michael', 'Michael (US male)'],
  ['bf_emma', 'Emma (UK female)'],
  ['bm_george', 'George (UK male)'],
]

export type VoiceStatus = 'loading' | 'ready' | 'error'
type Request = { text: string; voice: string; speed: number }

/** Browser speech, used until Kokoro is ready or if it fails. */
function fallback({ text, speed }: Request) {
  if (!('speechSynthesis' in window)) return
  const u = new SpeechSynthesisUtterance(text)
  u.rate = speed
  speechSynthesis.speak(u)
}

const keyOf = (r: Request) => `${r.voice} ${r.speed} ${r.text}`
/** How long to wait for Kokoro before the browser voice reads the line instead. */
const PATIENCE = 2000

export function useKokoroVoice() {
  const [status, setStatus] = useState<VoiceStatus>('loading')
  const [progress, setProgress] = useState(0)
  const worker = useRef<Worker | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)
  const made = useRef(new Map<string, Blob>())
  /** The line waiting to be heard. */
  const wanted = useRef<Request | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const isReady = useRef(false)

  const stop = useCallback(() => {
    wanted.current = null
    clearTimeout(timer.current)
    audio.current?.pause()
    window.speechSynthesis?.cancel()
  }, [])

  /** Reads the wanted line with whatever is available, once. */
  const say = useCallback((blob?: Blob) => {
    const req = wanted.current
    if (!req) return
    wanted.current = null
    clearTimeout(timer.current)
    if (!blob) return fallback(req)
    const url = URL.createObjectURL(blob)
    audio.current = new Audio(url)
    audio.current.onended = () => URL.revokeObjectURL(url)
    // Some browsers refuse to start audio this long after a click.
    audio.current.play().catch(() => fallback(req))
  }, [])

  useEffect(() => {
    // Phones use their built-in voice: the Kokoro model is too big for mobile data and memory.
    if (matchMedia('(pointer: coarse)').matches) return setStatus('error')
    const w = new Worker(new URL('../workers/kokoroWorker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    isReady.current = false
    w.onerror = () => setStatus('error')
    w.onmessage = ({ data }) => {
      if (data.type === 'progress') setProgress(Math.round(data.value))
      if (data.type === 'ready') (isReady.current = true), setStatus('ready')
      if (data.type === 'error') console.warn(data.message), setStatus('error')
      if (data.type === 'audio') made.current.set(data.key, data.blob)
      if (wanted.current && data.key === keyOf(wanted.current)) say(data.blob)
    }
    return () => {
      stop()
      w.terminate()
    }
  }, [stop, say])

  const speak = useCallback(
    (req: Request) => {
      stop()
      wanted.current = req
      const key = keyOf(req)
      const ready = made.current.get(key)
      if (ready || !isReady.current) return say(ready)
      worker.current?.postMessage({ now: { key, ...req } })
      timer.current = setTimeout(say, PATIENCE)
    },
    [stop, say],
  )

  /** Generates lines ahead of time, so they play the moment they are needed. */
  const prepare = useCallback((reqs: Request[]) => {
    if (!isReady.current) return
    worker.current?.postMessage({ next: reqs.map((r) => ({ key: keyOf(r), ...r })).filter((r) => !made.current.has(r.key)) })
  }, [])

  return { status, progress, speak, stop, prepare }
}
