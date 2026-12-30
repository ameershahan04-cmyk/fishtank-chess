import { KokoroTTS } from 'kokoro-js'

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX'
let tts: KokoroTTS

async function load() {
  const progress_callback = (p: { status: string; progress?: number; file?: string }) => {
    if (p.status === 'progress' && p.file?.endsWith('.onnx')) self.postMessage({ type: 'progress', value: p.progress })
  }
  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu
  if (await gpu?.requestAdapter().catch(() => null)) {
    try {
      return await KokoroTTS.from_pretrained(MODEL, { dtype: 'fp32', device: 'webgpu', progress_callback })
    } catch (e) {
      console.warn('WebGPU voice failed, using WASM', e)
    }
  }
  return KokoroTTS.from_pretrained(MODEL, { dtype: 'q8', device: 'wasm', progress_callback })
}

const ready = load().then(
  (model) => {
    tts = model
    self.postMessage({ type: 'ready' })
  },
  (e) => self.postMessage({ type: 'error', message: String(e) }),
)

type Voice = NonNullable<NonNullable<Parameters<KokoroTTS['generate']>[1]>['voice']>
type Job = { key: string; text: string; voice: Voice; speed: number }
let urgent: Job | null = null
let upcoming: Job[] = []
let busy = false

// The line on screen goes first (only the newest one), then lines for the moves coming up.
self.onmessage = async ({ data }: MessageEvent<{ now?: Job; next?: Job[] }>) => {
  if (data.now) urgent = data.now
  if (data.next) upcoming = data.next
  if (busy) return
  busy = true
  await ready
  while (urgent || upcoming.length) {
    const job: Job = urgent ?? upcoming.shift()!
    if (urgent) urgent = null
    try {
      const audio = await tts.generate(job.text, { voice: job.voice, speed: job.speed })
      self.postMessage({ type: 'audio', key: job.key, blob: audio.toBlob() })
    } catch (e) {
      self.postMessage({ type: 'failed', key: job.key, message: String(e) })
    }
  }
  busy = false
}
