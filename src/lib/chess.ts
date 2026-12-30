import { Chess, type Move, type Square } from 'chess.js'

export const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

export const uciOf = (m: { from: string; to: string; promotion?: string }) => m.from + m.to + (m.promotion ?? '')
export const fromUci = (u: string) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })

/** Plays a UCI move; null instead of chess.js's throw when it is illegal. */
export function tryMove(chess: Chess, uci: string): Move | null {
  try {
    return chess.move(fromUci(uci))
  } catch {
    return null
  }
}

export function after(fen: string, uci: string) {
  const c = new Chess(fen)
  return tryMove(c, uci) ? c : null
}

export function material(chess: Chess, color: 'w' | 'b') {
  let sum = 0
  for (const row of chess.board()) for (const p of row) if (p?.color === color) sum += VALUE[p.type]
  return sum
}

/** Static exchange: what the side to move can win by capturing on `square`. */
export function exchange(chess: Chess, square: Square): number {
  const takes = chess.moves({ verbose: true }).filter((m) => m.to === square && m.captured)
  if (!takes.length) return 0
  takes.sort((a, b) => (VALUE[a.piece] || 100) - (VALUE[b.piece] || 100))
  const m = takes[0]
  chess.move(m)
  const gain = Math.max(0, VALUE[m.captured!] - exchange(chess, square))
  chess.undo()
  return gain
}

/** Largest material the side to move can win off a piece (pawns ignored unless `pawns`). */
export function hanging(chess: Chess, pawns = false) {
  let best = 0
  for (const m of chess.moves({ verbose: true })) {
    if (!m.captured || (!pawns && m.captured === 'p')) continue
    chess.move(m)
    best = Math.max(best, VALUE[m.captured] - exchange(chess, m.to))
    chess.undo()
  }
  return best
}

/** My pieces the side to move can win, as square → points. */
function loose(c: Chess) {
  const out = new Map<string, number>()
  for (const m of c.moves({ verbose: true })) {
    if (!m.captured || m.captured === 'p') continue
    c.move(m)
    const gain = VALUE[m.captured] - exchange(c, m.to)
    c.undo()
    if (gain > (out.get(m.to) ?? 0)) out.set(m.to, gain)
  }
  return out
}

/** A real piece sacrifice: this move newly offers at least two points that do not come straight back. */
export function isSacrifice(fen: string, uci: string) {
  const c = new Chess(fen)
  const m = tryMove(c, uci)
  if (!m || m.promotion) return false
  // Pieces that were already hanging are not an offer made by this move.
  let before = new Map<string, number>()
  try {
    const flipped = fen.split(' ')
    flipped[1] = flipped[1] === 'w' ? 'b' : 'w'
    flipped[3] = '-'
    before = loose(new Chess(flipped.join(' ')))
  } catch {
    // In check: the flipped position is illegal, so nothing counts as already hanging.
  }
  const taken = m.captured ? VALUE[m.captured] : 0
  for (const [square, gain] of loose(c)) {
    const offered = gain - taken
    if (offered < 2 || (square !== m.to && before.has(square))) continue
    // If accepting it leaves something of theirs hanging that pays it back, it is a trade.
    const takes = c.moves({ verbose: true }).filter((t) => t.to === square && t.captured)
    const paidBack = takes.every((t) => {
      c.move(t)
      const counter = Math.max(0, ...[...loose(c)].filter(([sq]) => sq !== square).map(([, g]) => g))
      c.undo()
      return counter >= offered
    })
    if (!paidBack) return true
  }
  return false
}
