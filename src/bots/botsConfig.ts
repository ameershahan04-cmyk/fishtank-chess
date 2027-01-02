// Mechanics follow iwantcheckmate.com's shipped code where a bot exists there, otherwise his videos.
import { Chess, type Move, type Square } from 'chess.js'
import type { Engine, Line } from '../hooks/useStockfishWorker.ts'
import { after, exchange, hanging, isSacrifice, material, tryMove, uciOf, VALUE } from '../lib/chess.ts'
import { classify, winPct } from '../lib/review.ts'
import { findTrap } from '../lib/trap.ts'

export type Category = 'tactical' | 'chaos' | 'eval'
export type BotState = {
  elo?: number
  moves: number
  captures: number
  light: boolean
  premove?: string
}
export type BotContext = {
  engine: Engine
  fen: string
  state: BotState
  /** The opponent's last move and the position it was played from. */
  last: { fen: string; uci: string } | null
  /** How long the opponent had since this bot last moved. */
  waitedMs: number
}
export type BotMove = {
  uci: string
  note: string
  candidates?: Line[]
  trap?: { reply: string; swing: number }
}
export type Bot = {
  id: string
  name: string
  emoji: string
  color: string
  category: Category
  level: 'Easy' | 'Medium' | 'Hard' | 'Brutal' | 'Chaos'
  gimmick: string
  beat: string
  headliner?: boolean
  pick(ctx: BotContext): Promise<BotMove>
  /** Thinks while the opponent is to move; returns the premove it locks in. */
  ponder?(ctx: BotContext): Promise<string | undefined>
}

export const newBotState = (): BotState => ({ moves: 0, captures: 0, light: true })

const MOVETIME = 350
const legal = (fen: string) => new Chess(fen).moves({ verbose: true })
const random = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]
/** Every legal move, scored. */
const rankAll = (c: BotContext, movetime = 600) => c.engine.search(c.fen, { multipv: legal(c.fen).length, movetime })
const top = (c: BotContext, multipv = 10) => c.engine.search(c.fen, { multipv, movetime: MOVETIME })

async function best(c: BotContext, note = 'Top engine move.'): Promise<BotMove> {
  const lines = await top(c)
  return { uci: lines[0].move, note, candidates: lines }
}

// [elo, max centipawns thrown away, softmax temperature] — from the site's strength table.
const STRENGTH: [number, number, number][] = [
  [3400, 7, 2], [3000, 22, 6], [2600, 40, 12], [2200, 66, 21], [1800, 110, 36], [1400, 185, 62],
  [1000, 305, 105], [600, 550, 190], [200, 1000, 340], [0, 1e9, 1000],
]

async function atElo(c: BotContext, elo: number): Promise<BotMove> {
  const note = `Playing at ${elo} ELO.`
  if (elo >= 3600) return best(c, note)
  const moves = legal(c.fen)
  if (elo <= 0) return { uci: uciOf(random(moves)), note }
  const [, maxLoss, temp] = STRENGTH.find((row) => elo >= row[0])!
  // Stronger settings refuse to hang bigger pieces.
  const limit = elo > 1600 ? 1 : elo > 1200 ? 3 : elo > 900 ? 5 : 9
  const sane = new Set(moves.filter((m) => hanging(new Chess(m.after), true) <= limit).map(uciOf))
  const lines = await top(c, 18)
  const pool = lines.filter((l) => (!sane.size || sane.has(l.move)) && lines[0].score - l.score <= maxLoss)
  if (!pool.length) return { uci: lines[0].move, note, candidates: lines }
  const weights = pool.map((l) => Math.exp((l.score - lines[0].score) / temp))
  let roll = Math.random() * weights.reduce((a, b) => a + b, 0)
  const chosen = pool.find((_, i) => (roll -= weights[i]) <= 0) ?? pool[0]
  return { uci: chosen.move, note, candidates: lines }
}

/** Bots whose rating reacts to the game. */
function eloBot(start: number, next: (c: BotContext, elo: number) => number | Promise<number>) {
  return async (c: BotContext) => {
    c.state.elo = Math.max(0, Math.min(3600, await next(c, c.state.elo ?? start)))
    return atElo(c, c.state.elo)
  }
}

/** Where the opponent's last move ranked: 0 = best. */
async function lastRank(c: BotContext) {
  if (!c.last) return null
  const n = legal(c.last.fen).length
  const lines = await c.engine.search(c.last.fen, { multipv: n, movetime: 600 })
  const rank = lines.findIndex((l) => l.move === c.last!.uci)
  return rank < 0 ? null : { rank, total: lines.length, lines }
}

async function trickyfish(c: BotContext): Promise<BotMove> {
  const lines = await c.engine.search(c.fen, { multipv: 12, depth: 14, movetime: 3000 })
  const loss = (l: Line) => winPct(lines[0].score) - winPct(l.score)
  // Never worse than a small inaccuracy.
  const sound = lines.filter((l) => loss(l) <= 7 && l.score > -250)
  const traps: { line: Line; trap: NonNullable<Awaited<ReturnType<typeof findTrap>>> }[] = []
  for (const line of sound) {
    const trap = await findTrap(c.engine, c.fen, line.move, line.score)
    if (trap) traps.push({ line, trap })
  }
  // A trap on a quieter move beats one on the obvious best move; then the biggest swing.
  traps.sort((a, b) => Number(a.line === lines[0]) - Number(b.line === lines[0]) || b.trap.swing - a.trap.swing)
  if (traps.length) {
    const { line, trap } = traps[0]
    return {
      uci: line.move,
      note: `Bait set: if you play ${trap.san}, the eval swings ${(trap.swing / 100).toFixed(1)} my way.`,
      trap: { reply: trap.reply, swing: trap.swing },
      candidates: lines,
    }
  }
  // No trap: give the opponent the position where the right reply stands out from the rest the most.
  let hardest = { line: lines[0], gap: 0 }
  for (const line of sound.slice(0, 5)) {
    const pos = after(c.fen, line.move)!
    if (pos.isGameOver()) continue
    const replies = await c.engine.search(pos.fen(), { multipv: 3, depth: 10 })
    if (replies.length < 2) continue
    const gap = winPct(replies[0].score) - winPct(replies[replies.length - 1].score) - loss(line)
    if (gap > hardest.gap) hardest = { line, gap }
  }
  return { uci: hardest.line.move, note: 'No trap here, so: the position where your reply is hardest to find.', candidates: lines }
}

async function premovefish(c: BotContext): Promise<BotMove> {
  const queued = c.state.premove
  c.state.premove = undefined
  if (queued && after(c.fen, queued)) return { uci: queued, note: 'Premove fired instantly.' }
  const lines = await c.engine.search(c.fen, { multipv: 10, movetime: 150 })
  return { uci: lines[0].move, note: queued ? 'Premove was illegal; a quick move instead.' : 'No premove queued.', candidates: lines }
}

/** Runs on the opponent's time: assume they find the best move, and lock in the answer to it. */
async function premoveAhead(c: BotContext) {
  const [line] = await c.engine.search(c.fen, { multipv: 1, movetime: 150 })
  const predicted = line && after(c.fen, line.move)
  if (!predicted || predicted.isGameOver()) return
  return line.pv[1] ?? (await c.engine.search(predicted.fen(), { multipv: 1, movetime: 100 }))[0]?.move
}

/**
 * The best sacrifice here that Game Review would label Brilliant: same `classify` rule, and with
 * `confirm` the same depth. Review gives nothing when another move already wins outright.
 */
async function soundSacrifice(c: BotContext, fen: string, confirm = true) {
  const sacs = legal(fen).filter((m) => !m.san.includes('#') && isSacrifice(fen, uciOf(m)))
  if (!sacs.length) return null
  const depth = confirm ? 14 : 10
  const [first, second] = await c.engine.search(fen, { multipv: 2, depth })
  if (second && winPct(second.score) >= 92) return null
  const gap = second ? winPct(first.score) - winPct(second.score) : 0
  const judge = async (m: Move, d: number) => {
    const [reply] = await c.engine.search(m.after, { multipv: 1, depth: d })
    if (!reply) return null
    const winAfter = winPct(-reply.score)
    const loss = uciOf(m) === first.move ? 0 : Math.max(0, winPct(first.score) - winAfter)
    const ok = classify({ ply: 99, loss, isBest: false, winAfter, gap, sacrifice: true, recapture: false, previousLoss: 0, missedMate: false }) === 'brilliant'
    return ok ? winAfter : null
  }
  let found: { uci: string; win: number } | null = null
  for (const m of sacs) {
    // A quick screen first, so the deep search only runs on real candidates.
    let win = await judge(m, 10)
    if (win !== null && confirm) win = await judge(m, depth)
    if (win !== null && win > (found?.win ?? 0)) found = { uci: uciOf(m), win }
  }
  return found
}

async function brilliantfish(c: BotContext): Promise<BotMove> {
  const lines = await c.engine.search(c.fen, { multipv: 8, depth: 13 })
  // Mate comes first.
  if (lines[0].mate && lines[0].mate > 0) return { uci: lines[0].move, note: `Mate in ${lines[0].mate}.`, candidates: lines }
  const now = await soundSacrifice(c, c.fen)
  if (now) return { uci: now.uci, note: 'A sound sacrifice: !!', candidates: lines }
  // Nothing yet: among decent moves, take the one most likely to allow a sacrifice next turn,
  // judged over the replies the opponent is likeliest to choose.
  let setup: { uci: string; chances: number } | null = null
  try {
    for (const line of lines.filter((l) => winPct(lines[0].score) - winPct(l.score) <= 6).slice(0, 3)) {
      const pos = after(c.fen, line.move)!
      if (pos.isGameOver()) continue
      let chances = 0
      for (const [i, reply] of (await c.engine.search(pos.fen(), { multipv: 2, depth: 8 })).entries()) {
        const next = after(pos.fen(), reply.move)!
        if (await soundSacrifice(c, next.fen(), false)) chances += 2 - i
      }
      if (chances > (setup?.chances ?? 0)) setup = { uci: line.move, chances }
    }
  } catch {
    setup = null
  }
  if (setup) return { uci: setup.uci, note: 'Setting up a sacrifice.', candidates: lines }
  const only = lines.length > 1 && lines[0].score - lines[1].score >= 150
  return { uci: lines[0].move, note: only ? 'Only move that holds.' : 'No brilliancy here yet.', candidates: lines }
}

/** Plays the best move passing `filter`; falls back to the plain best move. */
async function bestWhere(c: BotContext, filter: (m: Move) => boolean, yes: string, no: string): Promise<BotMove> {
  const ok = new Set(legal(c.fen).filter(filter).map(uciOf))
  const lines = await rankAll(c)
  const hit = lines.find((l) => ok.has(l.move))
  return { uci: (hit ?? lines[0]).move, note: hit ? yes : no, candidates: lines.slice(0, 10) }
}

async function simpfish(c: BotContext): Promise<BotMove> {
  const pos = new Chess(c.fen)
  const them = pos.turn() === 'w' ? 'b' : 'w'
  const queen = pos.findPiece({ type: 'q', color: them })[0]
  if (!queen) return best(c, 'Your queen is gone. Now the king.')
  const lines = await rankAll(c)
  const moves = new Map(legal(c.fen).map((m) => [uciOf(m), m]))
  const patient = lines.filter((l) => !moves.get(l.move)!.san.includes('#'))
  const pool = patient.length ? patient : lines
  const near = pool.filter((l) => pool[0].score - l.score <= 80)
  const grab = pool.find((l) => moves.get(l.move)!.to === queen && pool[0].score - l.score <= 300)
  // Attackers on the queen after our move, counted as if it were still our turn.
  const pressure = (l: Line) => new Chess(moves.get(l.move)!.after).attackers(queen as Square, pos.turn()).length
  const chosen = grab ?? [...near].sort((a, b) => pressure(b) - pressure(a))[0]
  return { uci: chosen.move, note: grab ? 'Queen acquired.' : 'Hunting your queen.', candidates: lines.slice(0, 10) }
}

async function scaredfish(c: BotContext): Promise<BotMove> {
  const parts = c.fen.split(' ')
  parts[0] = parts[0].replaceAll(parts[1] === 'w' ? 'p' : 'P', parts[1] === 'w' ? 'q' : 'Q')
  parts[3] = '-'
  const real = new Set(legal(c.fen).map(uciOf))
  try {
    const hit = (await c.engine.search(parts.join(' '), { multipv: 10, depth: 8 })).find((l) => real.has(l.move))
    if (hit) return { uci: hit.move, note: 'So many queens. So many.' }
  } catch {
    // The imaginary position can be impossible enough to crash the engine.
  }
  return best(c, 'Snapped back to reality.')
}

export const BOTS: Bot[] = [
  {
    id: 'trickyfish', name: 'Trickyfish', emoji: '🎣', color: '#7c3aed', category: 'tactical', level: 'Hard', headliner: true,
    gimmick: 'Plays slightly worse moves that punish your natural reply.',
    beat: 'When a capture looks free, find their follow-up before taking it.',
    pick: trickyfish,
  },
  {
    id: 'premovefish', name: 'Premovefish', emoji: '⚡', color: '#f59e0b', category: 'chaos', level: 'Medium', headliner: true,
    gimmick: 'Locks its move in before you move, expecting your best reply.',
    beat: 'Play a good move that is not the top one; its premove no longer fits.',
    pick: premovefish,
    ponder: premoveAhead,
  },
  {
    id: 'brilliantfish', name: 'Brilliantfish', emoji: '💎', color: '#1baca6', category: 'tactical', level: 'Brutal', headliner: true,
    gimmick: 'Hunts for sound piece sacrifices and only-moves.',
    beat: 'Keep pieces defended and trade early so there is nothing to sacrifice into.',
    pick: brilliantfish,
  },
  {
    id: 'drawfish', name: 'DrawFish', emoji: '🤝', color: '#64748b', category: 'eval', level: 'Medium',
    gimmick: 'Plays whatever keeps the eval closest to 0.00.',
    beat: 'Grab an advantage and keep it; it will hand material back to stay level.',
    pick: async (c) => {
      const lines = await rankAll(c)
      const even = lines.reduce((a, b) => (Math.abs(b.score) < Math.abs(a.score) ? b : a))
      return { uci: even.move, note: `Balance restored: ${(even.score / 100).toFixed(2)}.`, candidates: lines.slice(0, 10) }
    },
  },
  {
    id: 'mirrorfish', name: 'MirrorFish', emoji: '🪞', color: '#38bdf8', category: 'eval', level: 'Chaos',
    gimmick: 'Plays its nth best move, where n is the rank of your last move.',
    beat: 'Play badly on purpose when it does not cost you, then find best moves at the key moment.',
    pick: async (c) => {
      const r = await lastRank(c)
      const n = !r ? 1 : r.rank < 4 ? r.rank + 1 : 5
      const lines = await top(c, 10)
      return { uci: (lines[n - 1] ?? lines[lines.length - 1]).move, note: `Mirroring: my #${n} move.`, candidates: lines }
    },
  },
  {
    id: 'clockfish', name: 'ClockFish', emoji: '⏱️', color: '#fb7185', category: 'chaos', level: 'Chaos',
    gimmick: 'Starts your turn at 0 ELO and climbs to 3600 over five seconds.',
    beat: 'Move fast. Under a second keeps it very weak.',
    pick: (c) => atElo(c, !c.last ? 0 : Math.min(36, Math.floor((c.waitedMs / 5000) * 36)) * 100),
  },
  {
    id: 'alternatefish', name: 'Alternatefish', emoji: '🎭', color: '#a855f7', category: 'chaos', level: 'Chaos',
    gimmick: 'Swaps between 3600 and 250 ELO every time it captures.',
    beat: 'Offer it a capture while it is strong, then attack during the 250 phase.',
    pick: async (c) => {
      const strong = c.state.captures % 2 === 0
      const mate = legal(c.fen).find((m) => m.san.includes('#'))
      const move = strong ? await best(c, 'Full strength.') : mate ? { uci: uciOf(mate), note: 'Even I see that.' } : await atElo(c, 250)
      if (after(c.fen, move.uci)!.history({ verbose: true })[0].captured) c.state.captures++
      return move
    },
  },
  {
    id: 'zebrafish', name: 'ZebraFish', emoji: '🦓', color: '#e2e8f0', category: 'chaos', level: 'Medium',
    gimmick: 'Alternates between moving onto light and dark squares.',
    beat: 'Work out which colour is next: half its options are off the table.',
    pick: async (c) => {
      const want = c.state.light ? 'light' : 'dark'
      c.state.light = !c.state.light
      const board = new Chess()
      return bestWhere(c, (m) => board.squareColor(m.to) === want, `Onto a ${want} square.`, `No ${want} square available.`)
    },
  },
  {
    id: 'torturefish', name: 'TortureFish', emoji: '⛓️', color: '#dc2626', category: 'eval', level: 'Brutal',
    gimmick: 'Refuses to mate until your king is all alone.',
    beat: 'Keep one pawn alive and play for stalemate or the 50-move rule.',
    pick: (c) => {
      const alone = new Chess(c.fen)
      const them = alone.turn() === 'w' ? 'b' : 'w'
      const bare = material(alone, them) === 0
      return bestWhere(c, (m) => bare || !m.san.includes('#'), 'Not yet. More to collect.', 'No choice but to finish it.')
    },
  },
  {
    id: 'checkfish', name: 'CheckFish', emoji: '🔔', color: '#f97316', category: 'tactical', level: 'Medium',
    gimmick: 'If it can give check, it must.',
    beat: 'Tuck your king behind pawns; let its useless checks throw pieces away.',
    pick: (c) => bestWhere(c, (m) => /[+#]/.test(m.san), 'Check!', 'No checks to give.'),
  },
  {
    id: 'betafish', name: 'BetaFish', emoji: '🥈', color: '#94a3b8', category: 'eval', level: 'Hard',
    gimmick: 'Always plays the second best move.',
    beat: 'Create positions with one great move: it has to skip it.',
    pick: async (c) => {
      const lines = await top(c)
      return { uci: (lines[1] ?? lines[0]).move, note: 'Silver medal move.', candidates: lines }
    },
  },
  {
    id: 'geometricfish', name: 'GeometricFish', emoji: '🎲', color: '#22c55e', category: 'chaos', level: 'Hard',
    gimmick: 'Plays its nth best move with probability (1/2)^n.',
    beat: 'Stay solid. Sooner or later it rolls a 5th-best move.',
    pick: async (c) => {
      const lines = await top(c, 6)
      let roll = Math.random()
      const i = [0.5, 0.25, 0.12, 0.06, 0.04, 0.03].findIndex((p) => (roll -= p) < 0)
      const n = Math.min(i < 0 ? 5 : i, lines.length - 1)
      return { uci: lines[n].move, note: `Rolled my #${n + 1} move.`, candidates: lines }
    },
  },
  {
    id: 'scaredfish', name: 'ScaredFish (Delusional)', emoji: '😱', color: '#eab308', category: 'eval', level: 'Easy',
    gimmick: 'Thinks every one of your pawns is a queen.',
    beat: 'March pawns forward and watch it panic.',
    pick: scaredfish,
  },
  {
    id: 'simpfish', name: 'SimpFish', emoji: '👑', color: '#ec4899', category: 'tactical', level: 'Hard',
    gimmick: 'Wants your queen first; will not mate while you have one.',
    beat: 'Use your queen as bait and never give it up.',
    pick: simpfish,
  },
  {
    id: 'blunderfish', name: 'BlunderFish', emoji: '🤡', color: '#f43f5e', category: 'chaos', level: 'Brutal',
    gimmick: 'Full strength, but 5% of moves are random.',
    beat: 'Survive, and be ready to punish the one-in-twenty.',
    pick: async (c) => {
      const move = await best(c)
      const others = legal(c.fen).filter((m) => uciOf(m) !== move.uci)
      return Math.random() < 0.05 && others.length ? { uci: uciOf(random(others)), note: 'Oops.' } : move
    },
  },
  {
    id: 'panicfish', name: 'PanicFish', emoji: '🚨', color: '#ef4444', category: 'eval', level: 'Hard',
    gimmick: 'Loses 300 ELO every time you check it.',
    beat: 'Check it early and often, even with harmless checks.',
    pick: eloBot(3600, (c, elo) => (new Chess(c.fen).inCheck() ? elo - 300 : elo)),
  },
  {
    id: 'tiredfish', name: 'TiredFish', emoji: '😴', color: '#6366f1', category: 'eval', level: 'Hard',
    gimmick: 'Loses 50 ELO every move.',
    beat: 'Drag the game out. Trade queens and wait.',
    pick: eloBot(3600, (c) => 3600 - 50 * c.state.moves),
  },
  {
    id: 'gainsfish', name: 'Tony Gains', emoji: '📈', color: '#10b981', category: 'eval', level: 'Medium',
    gimmick: 'Starts at 250 and gains 200 each time you miss the best move.',
    beat: 'Play accurately from move one.',
    pick: eloBot(250, async (c, elo) => ((await lastRank(c))?.rank ? elo + 200 : elo)),
  },
  {
    id: 'rooksacfish', name: 'RookSacFish', emoji: '🗼', color: '#b45309', category: 'tactical', level: 'Medium',
    gimmick: 'If it can sacrifice a rook, it must.',
    beat: 'Put pieces where its rooks can reach them for free.',
    pick: (c) =>
      bestWhere(
        c,
        (m) => m.piece === 'r' && exchange(new Chess(m.after), m.to) - VALUE[m.captured ?? 'k'] >= 3,
        'Take my rook. Please.',
        'No rook to give away.',
      ),
  },
  {
    id: 'greedfish', name: 'GreedFish', emoji: '💸', color: '#84cc16', category: 'eval', level: 'Hard',
    gimmick: 'Loses 100 ELO for every point of material you are down.',
    beat: 'Sacrifice small and often, keeping compensation.',
    pick: eloBot(3600, (c, elo) => {
      const pos = new Chess(c.fen)
      const me = pos.turn()
      return Math.min(elo, 3600 - 100 * Math.max(0, material(pos, me) - material(pos, me === 'w' ? 'b' : 'w')))
    }),
  },
  {
    id: 'worstfish', name: 'SpiteFish', emoji: '🗑️', color: '#78716c', category: 'eval', level: 'Hard',
    gimmick: 'Loses 500 ELO when you play the worst move on the board.',
    beat: 'Find a quiet moment where the worst move is survivable.',
    pick: eloBot(3600, async (c, elo) => {
      const r = await lastRank(c)
      return r && r.total > 1 && r.rank === r.total - 1 ? elo - 500 : elo
    }),
  },
  {
    id: 'humblefish', name: 'HumbleFish', emoji: '🙇', color: '#0ea5e9', category: 'eval', level: 'Hard',
    gimmick: 'Loses 100 ELO every time you play the best move.',
    beat: 'Play your sharpest chess; accuracy drains it.',
    pick: eloBot(3600, async (c, elo) => ((await lastRank(c))?.rank === 0 ? elo - 100 : elo)),
  },
  {
    id: 'top3fish', name: 'Top3Fish', emoji: '🎰', color: '#d946ef', category: 'chaos', level: 'Brutal',
    gimmick: 'Picks one of its top three moves at random.',
    beat: 'Sharp positions make its third choice much worse than its first.',
    pick: async (c) => {
      const lines = await top(c, 3)
      return { uci: random(lines).move, note: 'One of my top three.', candidates: lines }
    },
  },
  {
    id: 'growthfish', name: 'Martin (Growing)', emoji: '🌱', color: '#4ade80', category: 'chaos', level: 'Medium',
    gimmick: 'Starts at 250 ELO and gains 100 every move.',
    beat: 'Win in the opening, before it grows up.',
    pick: eloBot(250, (c) => 250 + 100 * c.state.moves),
  },
  {
    id: 'ragefish', name: 'Martin (Hungry)', emoji: '🍔', color: '#fbbf24', category: 'chaos', level: 'Medium',
    gimmick: 'Gains 1000 ELO when it captures or checks.',
    beat: 'Give it nothing to eat and keep your king covered.',
    pick: async (c) => {
      const move = await atElo(c, c.state.elo ?? 250)
      const played = after(c.fen, move.uci)!.history({ verbose: true })[0]
      if (played.captured || /[+#]/.test(played.san)) c.state.elo = Math.min(3600, (c.state.elo ?? 250) + 1000)
      return move
    },
  },
]

export const botById = (id: string) => BOTS.find((b) => b.id === id)!

/** Runs a bot and guarantees a legal move comes back. */
export async function botMove(bot: Bot, ctx: BotContext): Promise<BotMove> {
  const move = await bot.pick(ctx)
  ctx.state.moves++
  if (tryMove(new Chess(ctx.fen), move.uci)) return move
  return { uci: uciOf(legal(ctx.fen)[0]), note: 'Fallback move.' }
}
