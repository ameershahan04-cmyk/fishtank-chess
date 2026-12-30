import { Chess, type Move } from 'chess.js'
import type { Engine } from '../hooks/useStockfishWorker.ts'
import { isSacrifice, uciOf } from './chess.ts'
import { grade, parsePgn } from './review.ts'

export type Site = 'chesscom' | 'lichess'
export type FoundGame = { url: string; pgn: string; white: string; black: string; date: number }
export type Hit = { game: FoundGame; ply: number; san: string; fen: string; from: string; to: string; color: 'w' | 'b' }

/** Accepts a bare username or a profile link. */
export function username(input: string) {
  const name = input.trim().replace(/\/+$/, '').split('/').pop()!.replace(/^@/, '')
  if (!/^[\w-]{2,30}$/.test(name)) throw new Error('That does not look like a username.')
  return name
}

async function get(url: string, signal: AbortSignal, accept = 'application/json') {
  const res = await fetch(url, { signal, headers: { Accept: accept } })
  if (res.status === 404) throw new Error('No player with that username.')
  if (res.status === 429) throw new Error('The site is rate limiting. Wait a minute and try again.')
  if (!res.ok) throw new Error(`The site answered ${res.status}.`)
  return res
}

// shortcut: newest 300 games only; raise it if people want whole histories.
export const MAX_GAMES = 300

/** Newest first. */
export async function fetchGames(site: Site, name: string, months: number, signal: AbortSignal): Promise<FoundGame[]> {
  const since = Date.now() - months * 31 * 86400_000
  if (site === 'lichess') {
    const query = `since=${since}&max=${MAX_GAMES}&pgnInJson=true&perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence`
    const res = await get(`https://lichess.org/api/games/user/${name}?${query}`, signal, 'application/x-ndjson')
    return (await res.text())
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l))
      .map((g) => ({
        url: `https://lichess.org/${g.id}`,
        pgn: g.pgn,
        white: g.players.white.user?.name ?? 'Anonymous',
        black: g.players.black.user?.name ?? 'Anonymous',
        date: g.createdAt,
      }))
  }
  const base = `https://api.chess.com/pub/player/${name.toLowerCase()}/games`
  const { archives } = await (await get(`${base}/archives`, signal)).json()
  const games: FoundGame[] = []
  for (const url of (archives as string[]).slice(-(months + 1)).reverse()) {
    const month = await (await get(url, signal)).json()
    for (const g of [...month.games].reverse())
      if (g.rules === 'chess' && g.pgn && g.end_time * 1000 >= since)
        games.push({ url: g.url, pgn: g.pgn, white: g.white.username, black: g.black.username, date: g.end_time * 1000 })
    if (games.length >= MAX_GAMES) break
  }
  return games.slice(0, MAX_GAMES)
}

/** Brilliant moves by `name`. Only moves that offer material can be Brilliant, so only those are searched. */
export async function findBrilliants(engine: Engine, game: FoundGame, name: string, depth = 14): Promise<Hit[]> {
  const color = game.white.toLowerCase() === name.toLowerCase() ? 'w' : 'b'
  let moves: Move[]
  try {
    moves = parsePgn(game.pgn)
  } catch {
    return []
  }
  const hits: Hit[] = []
  for (const [ply, m] of moves.entries()) {
    if (m.color !== color || m.san.includes('#') || !isSacrifice(m.before, uciOf(m))) continue
    const lines = await engine.search(m.before, { multipv: 2, depth })
    const [reply] = new Chess(m.after).isGameOver() ? [] : await engine.search(m.after, { multipv: 1, depth })
    if (grade(moves, ply, lines, reply).key === 'brilliant')
      hits.push({ game, ply: ply + 1, san: m.san, fen: m.after, from: m.from, to: m.to, color })
  }
  return hits
}
