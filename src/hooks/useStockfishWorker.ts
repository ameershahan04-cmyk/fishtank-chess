import { useEffect, useState } from 'react'

export type Line = { move: string; score: number; mate?: number; pv: string[] }
export type SearchOptions = { multipv?: number; depth?: number; movetime?: number }
export type Transport = { post(cmd: string): void; kill(): void }
export type Spawn = (onLine: (line: string) => void, onError: () => void) => Transport

/** Mate scores become large centipawn values so sorting and subtraction never see NaN. */
export const mateToCp = (mate: number) => (mate > 0 ? 10000 - mate * 10 : -10000 - mate * 10)

export function parseInfo(text: string): { rank: number; line: Line } | null {
  if (!text.startsWith('info ') || /\b(lowerbound|upperbound)\b/.test(text)) return null
  const score = text.match(/\bscore (cp|mate) (-?\d+)/)
  const pv = text.match(/ pv (.+)$/)
  if (!score || !pv) return null
  const n = Number(score[2])
  const moves = pv[1].trim().split(/\s+/)
  return {
    rank: Number(text.match(/\bmultipv (\d+)/)?.[1] ?? 1),
    line: { move: moves[0], pv: moves, ...(score[1] === 'mate' ? { mate: n, score: mateToCp(n) } : { score: n }) },
  }
}

/** One UCI engine. Searches queue up, so callers never interleave commands. */
export class Engine {
  private spawn: Spawn
  private io: Transport | null = null
  private listener: (line: string) => void = () => {}
  private abort: () => void = () => {}
  private queue: Promise<unknown> = Promise.resolve()

  constructor(spawn: Spawn) {
    this.spawn = spawn
  }

  /** Lines best-first, scored from the side to move. Empty when the game is over. */
  search(fen: string, opts: SearchOptions = {}): Promise<Line[]> {
    const run = () => this.run(fen, opts)
    const result = this.queue.then(run, run)
    this.queue = result.catch(() => {})
    return result
  }

  /** Drops the worker and rejects any search in flight. The next search starts a fresh one. */
  kill() {
    this.io?.kill()
    this.io = null
    const abort = this.abort
    this.abort = () => {}
    abort()
  }

  private run(fen: string, { multipv = 10, depth, movetime }: SearchOptions) {
    return new Promise<Line[]>((resolve, reject) => {
      if (!this.io) {
        this.io = this.spawn(
          (l) => this.listener(l),
          () => this.kill(),
        )
        this.io.post('uci')
      }
      const lines = new Map<number, Line>()
      // A crashed or wedged engine is thrown away.
      const timer = setTimeout(() => this.kill(), 30000)
      this.abort = () => {
        clearTimeout(timer)
        reject(new Error('Stockfish stopped responding'))
      }
      this.listener = (text) => {
        const info = parseInfo(text)
        if (info) lines.set(info.rank, info.line)
        if (!text.startsWith('bestmove')) return
        clearTimeout(timer)
        this.listener = () => {}
        this.abort = () => {}
        const best = text.split(' ')[1]
        // A search stopped mid-depth can leave the same move at two ranks; keep the better one.
        const ranked = [...lines].sort((a, b) => a[0] - b[0]).map(([, l]) => l)
          .filter((l, i, all) => all.findIndex((o) => o.move === l.move) === i)
        resolve(best === '(none)' ? [] : ranked.length ? ranked : [{ move: best, score: 0, pv: [best] }])
      }
      this.io.post(`setoption name MultiPV value ${multipv}`)
      this.io.post(`position fen ${fen}`)
      // A depth search is time-capped too, so a hard position cannot run into the watchdog above.
      this.io.post(depth ? `go depth ${depth} movetime ${movetime ?? 10000}` : `go movetime ${movetime ?? 300}`)
    })
  }
}

const spawnWorker: Spawn = (onLine, onError) => {
  const worker = new Worker(`${import.meta.env.BASE_URL}stockfish/stockfish-19-lite-single.js`)
  worker.onmessage = (e) => onLine(String(e.data))
  worker.onerror = onError
  return { post: (c) => worker.postMessage(c), kill: () => worker.terminate() }
}

export function useStockfishWorker() {
  const [engine] = useState(() => new Engine(spawnWorker))
  // kill() only drops the worker; the next search respawns it (safe under StrictMode).
  useEffect(() => () => engine.kill(), [engine])
  return engine
}

/** One engine per spare core, so a review can search many positions at once. */
export function useStockfishPool() {
  const [pool] = useState(() =>
    Array.from({ length: Math.max(1, Math.min(matchMedia('(pointer: coarse)').matches ? 2 : 8, (navigator.hardwareConcurrency || 4) - 1)) }, () => new Engine(spawnWorker)),
  )
  useEffect(() => () => pool.forEach((e) => e.kill()), [pool])
  return pool
}
