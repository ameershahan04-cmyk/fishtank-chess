// Puzzles come from Lichess's public API; its puzzle database is CC0.
import { Chess } from 'chess.js'
import { tryMove } from './chess.ts'

export type Puzzle = { id: string; fen: string; solution: string[]; rating: number; last: [string, string] }
type Raw = { game: { pgn: string }; puzzle: { id: string; rating: number; solution: string[] } }

/** The puzzle starts after the game's last move; solution[0] is the solver's move, then it alternates. */
export function toPuzzle({ game, puzzle }: Raw): Puzzle {
  const chess = new Chess()
  for (const san of game.pgn.split(' ')) chess.move(san)
  const last = chess.history({ verbose: true }).at(-1)!
  return { id: puzzle.id, rating: puzzle.rating, solution: puzzle.solution, fen: chess.fen(), last: [last.from, last.to] }
}

/** The move as UCI if it solves this step (any checkmate counts), else null. */
export function answer(fen: string, expected: string, from: string, to: string) {
  const uci = from + to + (expected.startsWith(from + to) ? expected.slice(4) : '')
  if (uci === expected) return uci
  const chess = new Chess(fen)
  return (tryMove(chess, uci) ?? tryMove(chess, uci + 'q')) && chess.isCheckmate() ? uci : null
}

const TIERS = ['easiest', 'easier', 'normal', 'harder', 'hardest']

/** A ramp from easy to hard. `add` is called once per tier, one request at a time. */
export async function loadRamp(add: (batch: Puzzle[]) => void, signal: AbortSignal) {
  for (const [i, tier] of TIERS.entries()) {
    const res = await fetch(`https://lichess.org/api/puzzle/batch/mix?nb=50&difficulty=${tier}`, { signal })
    if (!res.ok) throw new Error(res.status === 429 ? 'Lichess is rate limiting. Wait a minute.' : `Lichess answered ${res.status}.`)
    const batch = ((await res.json()).puzzles as Raw[]).map(toPuzzle).sort((a, b) => a.rating - b.rating)
    // Only a few from each lower tier, so a run climbs quickly.
    add(i < TIERS.length - 1 ? batch.filter((_, n) => n % 3 === 0).slice(0, 15) : batch)
  }
}

/** Lichess Storm's time bonus, in seconds, on reaching this many correct moves in a row. */
export function stormBonus(combo: number) {
  if (combo === 5) return 3
  if (combo === 12) return 5
  if (combo === 20) return 7
  return combo >= 30 && combo % 10 === 0 ? 10 : 0
}

export const MODES = {
  rush3: { site: 'Chess.com style', name: 'Rush 3 min', seconds: 180, lives: 3, rules: '3 minutes. Three strikes and you are out.' },
  rush5: { site: 'Chess.com style', name: 'Rush 5 min', seconds: 300, lives: 3, rules: '5 minutes. Three strikes and you are out.' },
  survival: { site: 'Chess.com style', name: 'Survival', seconds: 0, lives: 3, rules: 'No clock. Three strikes and you are out.' },
  storm: { site: 'Lichess style', name: 'Storm', seconds: 180, lives: Infinity, rules: '3 minutes. Combos add time; a mistake costs 10 seconds.' },
  streak: { site: 'Lichess style', name: 'Streak', seconds: 0, lives: 1, rules: 'No clock. One mistake ends it. You can skip one move.' },
} as const
export type Mode = keyof typeof MODES
