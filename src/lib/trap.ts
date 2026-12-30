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
  // What a human is likely to grab: the biggest captures, then checks.
  const greedy = pos
    .moves({ verbose: true })
    // Only replies that look sensible at a glance: nobody "grabs" a move that visibly loses the piece.
    .filter((m) => {
      if (!m.captured && !m.san.includes('+')) return false
      const attacked = new Chess(m.after).attackers(m.to, pos.turn() === 'w' ? 'b' : 'w').length > 0
      return VALUE[m.captured ?? 'k'] >= (attacked ? VALUE[m.piece] : 0)
    })
    .sort((a, b) => VALUE[b.captured ?? 'k'] - VALUE[a.captured ?? 'k'])
    .slice(0, 3)
  let found: { reply: string; san: string; swing: number } | null = null
  for (const reply of greedy) {
    const [answer] = await engine.search(reply.after, { multipv: 1, depth: 9 })
    if (!answer) continue
    const swing = answer.score - score
    if (swing >= 150 && swing > (found?.swing ?? 0)) found = { reply: uciOf(reply), san: reply.san, swing }
  }
  return found
}
