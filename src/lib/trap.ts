import { Chess } from 'chess.js'
import type { Engine } from '../hooks/useStockfishWorker.ts'
import { after, uciOf, VALUE } from './chess.ts'

/**
 * Is there a tempting reply to `move` that backfires? Trickyfish picks its moves with this,
 * and Game Review uses it to label Tricky moves. `score` is the move's eval for the mover.
 */
export async function findTrap(engine: Engine, fen: string, move: string, score: number) {
  const pos = after(fen, move)
  if (!pos) return null
  const them = pos.turn() === 'w' ? 'b' : 'w'
  // What a human is likely to play: captures and checks that do not visibly lose the piece,
  // plus whatever looks best at a glance (a one-ply search).
  const glance = (await engine.search(pos.fen(), { multipv: 3, depth: 1 })).map((l) => l.move)
  const tempting = pos
    .moves({ verbose: true })
    .filter((m) => {
      if (glance.includes(uciOf(m))) return true
      if (!m.captured && !m.san.includes('+')) return false
      const attacked = new Chess(m.after).attackers(m.to, them).length > 0
      return VALUE[m.captured ?? 'k'] >= (attacked ? VALUE[m.piece] : 0)
    })
    .sort((a, b) => VALUE[b.captured ?? 'k'] - VALUE[a.captured ?? 'k'])
    .slice(0, 6)
  let found: { reply: string; san: string; swing: number } | null = null
  for (const reply of tempting) {
    const [answer] = await engine.search(reply.after, { multipv: 1, depth: 9 })
    if (!answer) continue
    const swing = answer.score - score
    // It has to leave the trapper clearly better, not merely less worse.
    if (swing >= 100 && answer.score >= 80 && swing > (found?.swing ?? 0)) found = { reply: uciOf(reply), san: reply.san, swing }
  }
  return found
}
