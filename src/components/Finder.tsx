import { Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useStockfishPool } from '../hooks/useStockfishWorker.ts'
import { fetchGames, findBrilliants, MAX_GAMES, username, type Hit, type Site } from '../lib/finder.ts'
import { play } from '../lib/sound.ts'
import { Board } from './Board.tsx'
import { ClassIcon, PanelTitle } from './ui.tsx'

export function Finder({ onOpen }: { onOpen: (pgn: string, ply: number) => void }) {
  const pool = useStockfishPool()
  const [site, setSite] = useState<Site>('chesscom')
  const [name, setName] = useState('')
  const [months, setMonths] = useState(1)
  const [hits, setHits] = useState<Hit[]>([])
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const abort = useRef<AbortController | null>(null)
  // Games already scanned in this visit are not analyzed twice.
  const seen = useRef(new Map<string, Hit[]>())
  useEffect(() => () => abort.current?.abort(), [])

  async function scan(e: React.FormEvent) {
    e.preventDefault()
    abort.current?.abort()
    const run = (abort.current = new AbortController())
    setHits([])
    setBusy(true)
    try {
      const player = username(name)
      setStatus('Fetching games…')
      const games = await fetchGames(site, player, months, run.signal)
      let next = 0
      let done = 0
      let found = 0
      await Promise.all(
        pool.map(async (engine) => {
          while (next < games.length && !run.signal.aborted) {
            const game = games[next++]
            const key = `${player.toLowerCase()} ${game.url}`
            const result = seen.current.get(key) ?? (await findBrilliants(engine, game, player))
            if (run.signal.aborted) return
            seen.current.set(key, result)
            if (result.length) {
              found += result.length
              play('brilliant')
              setHits((h) => [...h, ...result].sort((a, b) => b.game.date - a.game.date))
            }
            setStatus(`Scanned ${++done} of ${games.length} games, ${found} brilliant so far…`)
          }
        }),
      )
      if (!run.signal.aborted)
        setStatus(games.length ? `Done: ${found} brilliant in ${games.length} games${games.length >= MAX_GAMES ? ' (the newest ones)' : ''}.` : 'No games in that period.')
    } catch (err) {
      if (!run.signal.aborted) setStatus(err instanceof Error ? err.message : String(err))
    }
    if (abort.current === run) setBusy(false)
  }

  const toggle = <T,>(value: T, set: (v: T) => void, options: [T, string][]) => (
    <div className="flex gap-1 rounded-md bg-[#21201d] p-1">
      {options.map(([v, label]) => (
        <button key={label} type="button" aria-pressed={value === v} onClick={() => set(v)} className={`rounded px-3 py-1.5 text-sm font-bold ${value === v ? 'bg-[#484644] text-white' : ''}`}>
          {label}
        </button>
      ))}
    </div>
  )

  return (
    <main className="min-w-0 flex-1 overflow-y-auto p-3">
      <div className="mx-auto max-w-5xl overflow-hidden rounded-lg bg-[#262522]">
        <PanelTitle><Sparkles size={22} className="text-[#1baca6]" /> Brilliant Move Finder</PanelTitle>
        <form onSubmit={scan} className="flex flex-wrap items-center justify-center gap-2 p-4">
          {toggle<Site>(site, setSite, [['chesscom', 'Chess.com'], ['lichess', 'Lichess']])}
          <input aria-label="Username or profile link" placeholder="Username or profile link" value={name} onChange={(e) => setName(e.target.value)} className="w-64 rounded-md border border-[#4a4845] bg-[#21201d] px-3 py-2" />
          {toggle(months, setMonths, [[1, '1 month'], [2, '2 months'], [3, '3 months']])}
          <button className="btn btn-primary" disabled={!name.trim()}>Find brilliant moves</button>
          {busy && <button type="button" className="btn" onClick={() => (abort.current?.abort(), setBusy(false), setStatus('Stopped.'))}>Stop</button>}
        </form>
        <p role="status" className="px-4 pb-3 text-center text-sm text-[#989795]">{status || 'Scans public games in your browser. Labels come from this app, so chess.com may disagree.'}</p>
        <div className="grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3">
          {hits.map((h) => (
            <article key={`${h.game.url} ${h.ply}`} className="tile space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <ClassIcon k="brilliant" /> {Math.ceil(h.ply / 2)}{h.color === 'w' ? '.' : '…'} {h.san}
              </div>
              <div className="flex">
                <Board fen={h.fen} orientation={h.color === 'w' ? 'white' : 'black'} arrows={[{ startSquare: h.from, endSquare: h.to, color: '#1baca6' }]} />
              </div>
              <p className="text-xs text-[#989795]">{h.game.white} vs {h.game.black}, {new Date(h.game.date).toLocaleDateString()}</p>
              <div className="flex gap-2">
                <button className="btn btn-primary flex-1" onClick={() => onOpen(h.game.pgn, h.ply)}>Review</button>
                <a className="btn flex-1" href={h.game.url} target="_blank" rel="noreferrer">Open game</a>
              </div>
            </article>
          ))}
        </div>
      </div>
    </main>
  )
}
