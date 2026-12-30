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
type Job = { id: number; text: string; voice: Voice; speed: number }
let pending: Job | null = null
let busy = false

// Only the newest request matters: stepping quickly through moves must not queue up old commentary.
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  pending = data
  if (busy) return
  busy = true
  await ready
  while (pending) {
    const job: Job = pending
    pending = null
    try {
      const audio = await tts.generate(job.text, { voice: job.voice, speed: job.speed })
      self.postMessage({ type: 'audio', id: job.id, blob: audio.toBlob() })
    } catch (e) {
      self.postMessage({ type: 'failed', id: job.id, message: String(e) })
    }
  }
  busy = false
}
