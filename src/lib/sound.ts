// Everything is synthesized with Web Audio, so there are no audio files to go missing.
let ctx: AudioContext | null = null
let master: AudioNode
let noise: AudioBuffer
let muted = false
try {
  muted = localStorage.getItem('muted') === '1'
} catch {
  // Storage can be unavailable; sound just stays on.
}

export const isMuted = () => muted
export function setMuted(value: boolean) {
  muted = value
  try {
    localStorage.setItem('muted', value ? '1' : '0')
  } catch {
    // Not remembered; fine.
  }
}

function audio() {
  if (!ctx) {
    ctx = new AudioContext()
    const comp = ctx.createDynamicsCompressor()
    comp.connect(ctx.destination)
    master = comp
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  void ctx.resume()
  return ctx
}

function envelope(at: number, dur: number, gain: number) {
  const vol = audio().createGain()
  const t = ctx!.currentTime + at
  vol.gain.setValueAtTime(0.0001, t)
  vol.gain.exponentialRampToValueAtTime(gain, t + 0.004)
  vol.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  vol.connect(master)
  return { vol, t }
}

function tone(freq: number, at: number, dur: number, gain = 0.2, type: OscillatorType = 'sine', to = freq) {
  const { vol, t } = envelope(at, dur, gain)
  const osc = ctx!.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  osc.frequency.exponentialRampToValueAtTime(to, t + dur)
  osc.connect(vol)
  osc.start(t)
  osc.stop(t + dur)
}

function hiss(at: number, dur: number, gain: number, freq: number, q = 1, to = freq) {
  const { vol, t } = envelope(at, dur, gain)
  const src = ctx!.createBufferSource()
  const filter = ctx!.createBiquadFilter()
  src.buffer = noise
  filter.type = 'bandpass'
  filter.Q.value = q
  filter.frequency.setValueAtTime(freq, t)
  filter.frequency.exponentialRampToValueAtTime(to, t + dur)
  src.connect(filter).connect(vol)
  src.start(t)
  src.stop(t + dur)
}

/** A wooden piece landing: a sharp click over a short body thump. */
function thock(at = 0, pitch = 1, power = 1) {
  hiss(at, 0.035, 0.5 * power, 2400 * pitch, 1.4)
  tone(210 * pitch, at, 0.09, 0.45 * power, 'sine', 90 * pitch)
  tone(620 * pitch, at, 0.04, 0.12 * power, 'triangle')
}

const chord = (notes: number[], step: number, dur: number, gain = 0.18, type: OscillatorType = 'triangle') =>
  notes.forEach((f, i) => tone(f, i * step, dur, gain, type))

const SOUNDS = {
  move: () => thock(),
  opponent: () => thock(0, 0.82),
  capture: () => (hiss(0, 0.11, 0.8, 1500, 0.7, 500), thock(0.015, 0.7, 1.3)),
  castle: () => (thock(0, 1.05), thock(0.11, 0.85)),
  check: () => (thock(), tone(880, 0.03, 0.18, 0.2, 'square'), tone(1320, 0.1, 0.25, 0.12, 'square')),
  promote: () => (hiss(0, 0.35, 0.25, 500, 3, 6000), chord([523, 659, 784, 1047], 0.07, 0.3)),
  premove: () => tone(900, 0, 0.05, 0.12, 'sine', 1200),
  start: () => (hiss(0, 0.25, 0.3, 300, 1, 3000), chord([392, 523, 659], 0.09, 0.3)),
  win: () => chord([523, 659, 784, 1047, 1319], 0.11, 0.6, 0.2),
  lose: () => chord([440, 370, 311, 220], 0.17, 0.5, 0.2, 'sawtooth'),
  draw: () => chord([440, 440, 392], 0.16, 0.4),
  brilliant: () => (thock(), chord([1047, 1319, 1568, 2093, 2637], 0.055, 0.45, 0.14, 'sine'), hiss(0.1, 0.6, 0.15, 7000, 4, 11000)),
  great: () => (thock(), chord([784, 1175], 0.09, 0.35, 0.18, 'sine')),
  trap: () => (thock(), tone(330, 0.05, 0.45, 0.14, 'sawtooth', 110), tone(349, 0.05, 0.45, 0.1, 'sawtooth', 116)),
  mistake: () => (thock(0, 0.8), tone(233, 0.06, 0.22, 0.18, 'square', 196)),
  blunder: () => (thock(0, 0.6, 1.4), tone(150, 0.05, 0.25, 0.2, 'sawtooth'), tone(98, 0.24, 0.45, 0.25, 'sawtooth', 70)),
}

export function play(name: keyof typeof SOUNDS) {
  if (!muted) SOUNDS[name]()
}

export function playMove(san: string, mine = true) {
  play(
    /[+#]/.test(san) ? 'check'
    : san.includes('=') ? 'promote'
    : san.includes('x') ? 'capture'
    : san.startsWith('O-O') ? 'castle'
    : mine ? 'move' : 'opponent',
  )
}
