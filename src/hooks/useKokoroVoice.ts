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

export function useKokoroVoice() {
  const [status, setStatus] = useState<VoiceStatus>('loading')
  const [progress, setProgress] = useState(0)
  const worker = useRef<Worker | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)
  const latest = useRef<{ id: number; req?: Request }>({ id: 0 })
  const isReady = useRef(false)

  const stop = useCallback(() => {
    latest.current.id++
    audio.current?.pause()
    window.speechSynthesis?.cancel()
  }, [])

  useEffect(() => {
    const w = new Worker(new URL('../workers/kokoroWorker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    isReady.current = false
    w.onerror = () => setStatus('error')
    w.onmessage = ({ data }) => {
      if (data.type === 'progress') setProgress(Math.round(data.value))
      if (data.type === 'ready') (isReady.current = true), setStatus('ready')
      if (data.type === 'error') console.warn(data.message), setStatus('error')
      if (data.id !== latest.current.id) return
      if (data.type === 'failed') fallback(latest.current.req!)
      if (data.type === 'audio') {
        const url = URL.createObjectURL(data.blob)
        audio.current = new Audio(url)
        audio.current.onended = () => URL.revokeObjectURL(url)
        audio.current.play().catch(() => {})
      }
    }
    return () => {
      stop()
      w.terminate()
    }
  }, [stop])

  const speak = useCallback(
    (req: Request) => {
      stop()
      latest.current.req = req
      if (isReady.current) worker.current?.postMessage({ id: latest.current.id, ...req })
      else fallback(req)
    },
    [stop],
  )

  return { status, progress, speak, stop }
}
