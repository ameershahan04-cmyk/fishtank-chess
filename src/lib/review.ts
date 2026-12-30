import { Chess, type Move } from 'chess.js'
import type { Engine, Line } from '../hooks/useStockfishWorker.ts'
import { after, isSacrifice, material, tryMove, uciOf } from './chess.ts'
import { findTrap } from './trap.ts'

export const CLASSES = {
  brilliant: { label: 'Brilliant', icon: '!!', color: '#1baca6' },
  great: { label: 'Great Move', icon: '!', color: '#5c8bb0' },
  best: { label: 'Best', icon: '★', color: '#96bc4b' },
  excellent: { label: 'Excellent', icon: '👍', color: '#96bc4b' },
  good: { label: 'Good', icon: '✔', color: '#81b64c' },
  book: { label: 'Book', icon: '📖', color: '#a88865' },
  tricky: { label: 'Tricky', icon: '!?', color: '#a855f7' },
  inaccuracy: { label: 'Inaccuracy', icon: '?!', color: '#f7c631' },
  mistake: { label: 'Mistake', icon: '?', color: '#e58f2a' },
  miss: { label: 'Miss', icon: '✖', color: '#ff6b6b' },
  blunder: { label: 'Blunder', icon: '??', color: '#ca3431' },
} as const
export type ClassKey = keyof typeof CLASSES

/** Win chance (0-100) for the side whose centipawn score this is. */
export const winPct = (cp: number) => 100 / (1 + Math.exp(-0.00368208 * cp))
export const moveAccuracy = (loss: number) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669))

export function classify(x: {
  ply: number
  loss: number
  isBest: boolean
  winAfter: number
  /** How much worse the second best move was, in win%; 0 when there was only one move. */
  gap: number
  sacrifice: boolean
  recapture: boolean
  previousLoss: number
  missedMate: boolean
}): ClassKey {
  if (x.sacrifice && x.loss <= 2 && x.winAfter >= 45 && x.winAfter - x.gap < 90) return 'brilliant'
  if (x.ply < 8 && x.loss <= 5) return 'book'
  if (x.isBest && x.gap >= 15 && !x.recapture && x.winAfter >= 35) return 'great'
  if (x.isBest || x.loss <= 0.5) return 'best'
  if (x.loss >= 10 && x.winAfter >= 45 && (x.previousLoss >= 10 || x.missedMate)) return 'miss'
  if (x.loss <= 2) return 'excellent'
  if (x.loss <= 5) return 'good'
  if (x.loss <= 10) return 'inaccuracy'
  if (x.loss <= 20) return 'mistake'
  return 'blunder'
}

const PIECES: Record<string, string> = { K: 'King', Q: 'Queen', R: 'Rook', B: 'Bishop', N: 'Knight' }

/** "Nbxd7+" → "Knight from b takes d7, check" */
export function spoken(san: string) {
  const tail = san.endsWith('#') ? ', checkmate' : san.endsWith('+') ? ', check' : ''
  const core = san.replace(/[+#!?]/g, '')
  if (core === 'O-O') return 'castles kingside' + tail
  if (core === 'O-O-O') return 'castles queenside' + tail
  const m = core.match(/^([KQRBN])?([a-h]?[1-8]?)(x)?([a-h][1-8])(?:=([QRBN]))?$/)
  if (!m) return san
  const [, piece, from, takes, to, promo] = m
  const name = piece ? PIECES[piece] : takes ? `${from} pawn` : ''
  const source = piece && from ? ` from ${from}` : ''
  const action = takes ? ' takes ' : piece ? ' to ' : ''
  return `${name}${source}${action}${to}${promo ? `, promotes to ${PIECES[promo]}` : ''}${tail}`.trim()
}

export type Reviewed = {
  ply: number
  color: 'w' | 'b'
  san: string
  uci: string
  from: string
  to: string
  fenBefore: string
  fenAfter: string
  key: ClassKey
  accuracy: number
  /** Eval after the move from White's side, in centipawns. */
  evalAfter: number
  mateAfter?: number
  best: { uci: string; san: string }
  followUp: string[]
  text: string
}

export function sanOf(fen: string, uci: string) {
  const c = new Chess(fen)
  return tryMove(c, uci)?.san ?? uci
}

function explain(m: Move, key: ClassKey, bestSan: string, reply: Line | undefined, sacrifice: boolean) {
  const move = spoken(m.san)
  const better = `${spoken(bestSan)} was the move.`
  // What the opponent's best line does next, for the "why".
  let why = ''
  if (reply) {
    const pos = new Chess(m.after)
    const me = m.color
    const them = me === 'w' ? 'b' : 'w'
    const balance = () => material(pos, me) - material(pos, them)
    const start = balance()
    const first = sanOf(m.after, reply.move)
    for (const u of reply.pv.slice(0, 5)) if (!tryMove(pos, u)) break
    if (reply.mate && reply.mate > 0) why = ` It allows mate in ${reply.mate}, starting with ${spoken(first)}.`
    else if (start - balance() >= 2) why = ` The reply ${spoken(first)} wins material.`
    else why = ` The engine answers with ${spoken(first)}.`
  }
  switch (key) {
    case 'brilliant': return `${move} is brilliant! You offer material, and the position still works for you.`
    case 'great': return `${move} is a great find. It was the only move that really worked here.`
    case 'best': return m.san.includes('#') ? `${move}. That ends the game.` : `${move} is the best move.${sacrifice ? ' A nice offer of material.' : ''}`
    case 'excellent': return `${move} is excellent, very close to the top choice.`
    case 'good': return `${move} is a good move, though ${spoken(bestSan)} was a little stronger.`
    case 'book': return `${move} is a book move. Standard opening play.`
    case 'tricky': return `${move} is tricky!`
    case 'inaccuracy': return `${move} is an inaccuracy. ${better}`
    case 'mistake': return `${move} is a mistake.${why} ${better}`
    case 'blunder': return `${move} is a blunder.${why} ${better}`
    case 'miss': return `${move} misses a chance. ${better}`
  }
}

/** Parses a PGN into verbose moves; throws with a readable message. */
export function parsePgn(pgn: string) {
  const game = new Chess()
  game.loadPgn(pgn.trim())
  const moves = game.history({ verbose: true })
  if (!moves.length) throw new Error('No moves found in that PGN.')
  return moves
}

export async function analyzeGame(engines: Engine[], moves: Move[], onProgress: (done: number, total: number) => void, cancelled = () => false, depth = 14) {
  const fens = [moves[0].before, ...moves.map((m) => m.after)]
  const evals: Line[][] = new Array(fens.length)
  let done = 0
  // Each engine takes one stretch of the game and walks it backwards, so what it learns about later
  // positions (a mate two moves on, say) is in its hash when it searches the earlier ones.
  const size = Math.ceil(fens.length / engines.length)
  await Promise.all(
    engines.map(async (engine, e) => {
      for (let i = Math.min(fens.length, (e + 1) * size) - 1; i >= e * size && !cancelled(); i--) {
        evals[i] = await engine.search(fens[i], { multipv: 2, depth })
        onProgress(++done, fens.length)
      }
    }),
  )
  if (cancelled()) return null

  // A move that looks bad gets a second, deeper look: shallow searches miss quiet mates and sacrifices.
  const suspect = moves.flatMap((_, i) => (grade(moves, i, evals[i], evals[i + 1][0]).loss > 5 ? [i, i + 1] : []))
  const again = [...new Set(suspect)]
  await Promise.all(
    engines.map(async (engine) => {
      for (let i = again.pop(); i !== undefined && !cancelled(); i = again.pop()) evals[i] = await engine.search(fens[i], { multipv: 2, depth: depth + 4, movetime: 2500 })
    }),
  )
  if (cancelled()) return null

  const out: Reviewed[] = []
  const tricky: { i: number; score: number }[] = []
  let previousLoss = 0
  for (const [i, m] of moves.entries()) {
    const lines = evals[i]
    const reply = evals[i + 1][0]
    const { uci, score, loss, sacrifice, key } = grade(moves, i, lines, reply, previousLoss)
    previousLoss = loss
    if (key === 'excellent' || key === 'good' || key === 'inaccuracy') tricky.push({ i, score })
    const bestSan = sanOf(m.before, lines[0].move)
    const white = m.color === 'w' ? 1 : -1
    out.push({
      ply: i,
      color: m.color,
      san: m.san,
      uci,
      from: m.from,
      to: m.to,
      fenBefore: m.before,
      fenAfter: m.after,
      key,
      accuracy: key === 'book' ? 100 : moveAccuracy(loss),
      evalAfter: score * white,
      mateAfter: reply?.mate ? -reply.mate * white : undefined,
      best: { uci: lines[0].move, san: bestSan },
      followUp: reply?.pv.slice(0, 6) ?? [],
      text: explain(m, key, bestSan, reply, sacrifice),
    })
  }
  // A second pass: sound but not-best moves (and small inaccuracies) with a tempting reply that backfires.
  await Promise.all(
    engines.map(async (engine) => {
      for (let t = tricky.pop(); t && !cancelled(); t = tricky.pop()) {
        const m = moves[t.i]
        const trap = await findTrap(engine, m.before, out[t.i].uci, t.score)
        if (!trap) continue
        out[t.i].key = 'tricky'
        out[t.i].text = `${spoken(m.san)} is tricky! It invites ${spoken(trap.san)}, and that reply backfires.`
      }
    }),
  )
  return cancelled() ? null : out
}

/** Grades one move from the engine lines before it and the best reply after it. */
export function grade(moves: Move[], i: number, lines: Line[], reply: Line | undefined, previousLoss = 0) {
  const m = moves[i]
  const uci = uciOf(m)
  // Score after the move, from the mover's side. No reply lines means the game ended.
  const score = reply ? -reply.score : new Chess(m.after).isCheckmate() ? 10000 : 0
  const bestScore = lines[0].score
  const isBest = uci === lines[0].move || m.san.includes('#')
  const winAfter = winPct(score)
  const loss = isBest ? 0 : Math.max(0, winPct(bestScore) - winAfter)
  const sacrifice = isSacrifice(m.before, uci)
  const key: ClassKey = m.san.includes('#') ? 'best' : classify({
    ply: i,
    loss,
    isBest,
    winAfter,
    gap: lines[1] ? winPct(bestScore) - winPct(lines[1].score) : 0,
    sacrifice,
    recapture: !!m.captured && moves[i - 1]?.to === m.to,
    previousLoss,
    missedMate: (lines[0].mate ?? 0) > 0 && !(reply?.mate && reply.mate < 0),
  })
  return { uci, score, loss, sacrifice, key }
}

/** Blend of arithmetic and harmonic means, so one disaster counts for more than one great move. */
export function gameAccuracy(moves: Reviewed[]) {
  if (!moves.length) return 100
  const acc = moves.map((m) => Math.max(1, m.accuracy))
  const mean = acc.reduce((a, b) => a + b, 0) / acc.length
  const harmonic = acc.length / acc.reduce((a, b) => a + 1 / b, 0)
  return (mean + harmonic) / 2
}

const RATING: [number, number][] = [[0, 100], [50, 400], [60, 700], [70, 1100], [80, 1600], [85, 1900], [90, 2300], [95, 2700], [100, 3200]]

/** A rough guess from accuracy alone; chess.com's formula is not public. */
export function estimateRating(accuracy: number) {
  const i = RATING.findIndex(([a]) => accuracy <= a)
  if (i <= 0) return RATING[0][1]
  const [a0, r0] = RATING[i - 1]
  const [a1, r1] = RATING[i]
  return Math.round((r0 + ((accuracy - a0) / (a1 - a0)) * (r1 - r0)) / 50) * 50
}

/** Is this an acceptable answer in "Retry Mistake"? Returns the win% thrown away. */
export async function retryLoss(engine: Engine, fen: string, uci: string) {
  const pos = after(fen, uci)!
  const [best] = await engine.search(fen, { multipv: 1, depth: 14 })
  const [reply] = await engine.search(pos.fen(), { multipv: 1, depth: 14 })
  if (best.move === uci || pos.isCheckmate()) return 0
  return Math.max(0, winPct(best.score) - winPct(reply ? -reply.score : 0))
}
