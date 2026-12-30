import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, FlipVertical2, SearchCheck, Volume2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Arrow } from 'react-chessboard'
import { useStockfishPool, useStockfishWorker } from '../hooks/useStockfishWorker.ts'
import { useKokoroVoice, VOICES } from '../hooks/useKokoroVoice.ts'
import { after, fromUci } from '../lib/chess.ts'
import { fetchGames, username, type FoundGame, type Site } from '../lib/finder.ts'
import { analyzeGame, CLASSES, estimateRating, gameAccuracy, parsePgn, retryLoss, spoken, winPct, type ClassKey, type Reviewed } from '../lib/review.ts'
import { play, playMove } from '../lib/sound.ts'
import { Board, EvalBar } from './Board.tsx'
import { Bubble, ClassIcon, PanelTitle, PlayerBar, Stage } from './ui.tsx'

type View =
  | { mode: 'move' }
  | { mode: 'best' }
  | { mode: 'follow'; step: number }
  | { mode: 'retry'; fen?: string; feedback?: string }

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const BAD: ClassKey[] = ['inaccuracy', 'mistake', 'blunder', 'miss']
const KEY_MOMENTS: ClassKey[] = ['brilliant', 'great', 'tricky', 'mistake', 'blunder', 'miss']

const PHASES = ['Opening', 'Middlegame', 'Endgame'] as const
/** Endgame once few pieces remain; the first ten moves are the opening. */
const phaseOf = (m: Reviewed) => ((m.fenBefore.split(' ')[0].match(/[nbrq]/gi)?.length ?? 0) <= 6 ? 'Endgame' : m.ply < 20 ? 'Opening' : 'Middlegame')
const phaseIcon = (accuracy: number): ClassKey => (accuracy >= 90 ? 'best' : accuracy >= 80 ? 'excellent' : accuracy >= 70 ? 'good' : accuracy >= 60 ? 'inaccuracy' : accuracy >= 45 ? 'mistake' : 'blunder')

export function Review({ initialPgn, initialPly = 0 }: { initialPgn: string; initialPly?: number }) {
  const engine = useStockfishWorker()
  const pool = useStockfishPool()
  const voice = useKokoroVoice()
  const [pgn, setPgn] = useState(initialPgn)
  const [moves, setMoves] = useState<Reviewed[] | null>(null)
  const [names, setNames] = useState({ w: 'White', b: 'Black' })
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [index, setIndex] = useState(0)
  const [view, setView] = useState<View>({ mode: 'move' })
  const [auto, setAuto] = useState(true)
  const [voiceId, setVoiceId] = useState('af_heart')
  const [rate, setRate] = useState(1)
  const [flipped, setFlipped] = useState(false)
  const run = useRef(0)
  const [site, setSite] = useState<Site>('chesscom')
  const [user, setUser] = useState('')
  const [recent, setRecent] = useState<FoundGame[]>([])
  const [loading, setLoading] = useState('')

  async function loadGames(e: React.FormEvent) {
    e.preventDefault()
    setRecent([])
    setLoading('Fetching games…')
    try {
      const games = await fetchGames(site, username(user), 1, AbortSignal.timeout(30000))
      setRecent(games.slice(0, 20))
      setLoading(games.length ? '' : 'No games in the last month.')
    } catch (err) {
      setLoading(err instanceof Error ? err.message : String(err))
    }
  }

  const start = useCallback(
    async (text: string) => {
      const id = ++run.current
      setError('')
      setMoves(null)
      try {
        const parsed = parsePgn(text)
        setNames({
          w: text.match(/\[White "([^"]*)"/)?.[1] ?? 'White',
          b: text.match(/\[Black "([^"]*)"/)?.[1] ?? 'Black',
        })
        setProgress('Starting Stockfish…')
        const result = await analyzeGame(pool, parsed, (d, t) => id === run.current && setProgress(`Analyzing position ${d} of ${t}…`), () => id !== run.current)
        if (!result || id !== run.current) return
        setMoves(result)
        setIndex(text === initialPgn ? Math.min(initialPly, result.length) : 0)
        setView({ mode: 'move' })
      } catch (e) {
        if (id === run.current) setError(e instanceof Error ? e.message : String(e))
      }
      if (id === run.current) setProgress('')
    },
    [pool, initialPgn, initialPly],
  )

  useEffect(() => {
    if (initialPgn) void start(initialPgn)
    return () => {
      run.current++
    }
  }, [initialPgn, start])

  const go = useCallback(
    (i: number) => {
      if (!moves) return
      const next = Math.max(0, Math.min(moves.length, i))
      setIndex(next)
      setView({ mode: 'move' })
      const m = moves[next - 1]
      if (!m || next === index) return
      if (m.key === 'brilliant' || m.key === 'great' || m.key === 'blunder' || m.key === 'mistake') play(m.key)
      else if (m.key === 'miss') play('mistake')
      else if (m.key === 'tricky') play('trap')
      else playMove(m.san, m.color === 'w')
    },
    [moves, index],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      // Only controls that use arrows themselves keep them; a clicked button or checkbox does not.
      if (e.target instanceof Element && e.target.closest('textarea, select, input[type=range]')) return
      const target = { ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: 0, ArrowDown: moves?.length }[e.key]
      if (target === undefined) return
      e.preventDefault()
      e.stopPropagation()
      go(target)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [go, index, moves])

  const current = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const move = moves?.[index - 1]
  const comment = move?.text ?? ''
  const narrate = () => comment && voice.speak({ text: comment, voice: voiceId, speed: rate })

  useEffect(() => {
    if (auto && comment) voice.speak({ text: comment, voice: voiceId, speed: rate })
    else voice.stop()
    // Speak on move changes only, not when a voice setting changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, moves])

  useEffect(() => {
    if (auto && moves) voice.prepare(moves.slice(index, index + 3).map((m) => ({ text: m.text, voice: voiceId, speed: rate })))
  }, [auto, index, moves, voiceId, rate, voice.status, voice.prepare])

  const followFens = useMemo(() => {
    if (!move) return []
    const fens = [move.fenAfter]
    for (const uci of move.followUp) {
      const next = after(fens[fens.length - 1], uci)
      if (!next) break
      fens.push(next.fen())
    }
    return fens
  }, [move])

  async function retry(from: string, to: string) {
    if (!move) return
    const uci = from + to + (fromUci(move.best.uci).promotion ?? '')
    const pos = after(move.fenBefore, uci) ?? after(move.fenBefore, from + to + 'q')
    if (!pos) return
    const played = pos.history()[0]
    playMove(played)
    setView({ mode: 'retry', fen: pos.fen(), feedback: `Checking ${played}…` })
    const loss = await retryLoss(engine, move.fenBefore, uci)
    const feedback = loss <= 2 ? `Correct! ${spoken(played)} works.` : loss <= 5 ? `Good, ${played} is fine, but there is better.` : `${played} is not it. Try again.`
    setView((v) => (v.mode === 'retry' && v.fen === pos.fen() ? { ...v, feedback } : v))
  }

  let fen = move?.fenAfter ?? moves?.[0]?.fenBefore ?? 'start'
  const arrows: Arrow[] = []
  const arrow = (uci: string, color: string) => arrows.push({ startSquare: uci.slice(0, 2), endSquare: uci.slice(2, 4), color })
  if (move && view.mode === 'best') (fen = move.fenBefore), arrow(move.best.uci, '#81b64c')
  if (move && view.mode === 'follow') {
    fen = followFens[view.step]
    const next = move.followUp[view.step]
    if (next && followFens[view.step + 1]) arrow(next, '#f7c631')
  }
  if (move && view.mode === 'retry') fen = view.fen ?? move.fenBefore
  if (fen === 'start') fen = START

  const shown = move && view.mode === 'move' ? move : undefined
  const orientation = flipped ? 'black' : 'white'

  const form = (
    <form
      className="tile flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        void start(pgn)
      }}
    >
      <label htmlFor="pgn" className="font-bold text-white">Paste a PGN</label>
      <textarea id="pgn" rows={5} value={pgn} onChange={(e) => setPgn(e.target.value)} placeholder="1. e4 e5 2. Nf3 …" />
      <button className="btn btn-primary btn-big" disabled={!pgn.trim() || !!progress}>Analyze</button>
      {progress && <p role="status" className="text-center text-sm">{progress}</p>}
      {error && <p role="alert" className="text-sm text-[#ff6b6b]">{error}</p>}
    </form>
  )
  const importer = (
    <div className="tile flex flex-col gap-2">
      <form className="flex flex-wrap gap-2" onSubmit={loadGames}>
        <select aria-label="Site" value={site} onChange={(e) => setSite(e.target.value as Site)}>
          <option value="chesscom">Chess.com</option>
          <option value="lichess">Lichess</option>
        </select>
        <input aria-label="Username" placeholder="Username" value={user} onChange={(e) => setUser(e.target.value)} className="min-w-0 flex-1 rounded-md border border-[#4a4845] bg-[#262522] px-2" />
        <button className="btn" disabled={!user.trim()}>Load games</button>
      </form>
      {loading && <p role="status" className="text-sm">{loading}</p>}
      <ul className="max-h-56 overflow-y-auto">
        {recent.map((g) => (
          <li key={g.url}>
            <button className="w-full rounded px-2 py-1 text-left text-sm hover:bg-[#3c3a37]" onClick={() => (setPgn(g.pgn), void start(g.pgn))}>
              {g.white} vs {g.black} <span className="text-[#989795]">{new Date(g.date).toLocaleDateString()}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
  const title = <PanelTitle><SearchCheck size={22} className="text-[#f7c631]" /> Game Review</PanelTitle>

  if (!moves)
    return (
      <Stage
        top={<PlayerBar avatar="♚" name="Black" />}
        bottom={<PlayerBar avatar="♔" name="White" />}
        board={<Board fen={START} orientation="white" />}
      >
        {title}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
          {importer}
          {form}
        </div>
      </Stage>
    )

  const sides = (['w', 'b'] as const).map((c) => {
    const own = moves.filter((m) => m.color === c)
    return { c, own, accuracy: gameAccuracy(own) }
  })
  const n = moves.length
  const y = (i: number) => 100 - winPct(i ? moves[i - 1].evalAfter : 20)
  const line = Array.from({ length: n + 1 }, (_, i) => `${i},${y(i)}`).join(' ')
  const evalText = !move ? '' : move.mateAfter ? `M${Math.abs(move.mateAfter)}` : Math.abs(move.evalAfter) >= 10000 ? '#' : `${move.evalAfter > 0 ? '+' : ''}${(move.evalAfter / 100).toFixed(2)}`

  const bar = (c: 'w' | 'b') => <PlayerBar avatar={c === 'w' ? '♔' : '♚'} name={names[c]} fen={fen} color={c} />

  const graph = (
    <div className="relative h-24 shrink-0 overflow-hidden rounded-md bg-[#403e3c]">
      <svg
        viewBox={`0 0 ${n} 100`}
        preserveAspectRatio="none"
        className="h-full w-full cursor-pointer"
        role="img"
        aria-label="Evaluation graph. Click to jump to a move; arrow keys step through."
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          go(Math.round(((e.clientX - box.left) / box.width) * n))
        }}
      >
        <polygon points={`0,100 ${line} ${n},100`} fill="#f8f8f8" />
        <line x1="0" x2={n} y1="50" y2="50" stroke="#78716c" vectorEffect="non-scaling-stroke" />
        <line x1={index} x2={index} y1="0" y2="100" stroke="#81b64c" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      {moves.map((m, i) =>
        KEY_MOMENTS.includes(m.key) ? (
          <button
            key={i}
            aria-label={`Move ${Math.floor(i / 2) + 1} ${m.san}, ${CLASSES[m.key].label}`}
            onClick={() => go(i + 1)}
            className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-1 ring-black/40"
            style={{ left: `${((i + 1) / n) * 100}%`, top: `${Math.max(5, Math.min(95, y(i + 1)))}%`, background: CLASSES[m.key].color }}
          />
        ) : null,
      )}
    </div>
  )

  const coach = (
    <Bubble avatar={<span aria-hidden className="text-5xl">🧑‍🏫</span>}>
      {!move && "Here's how the game went. Press the right arrow key or Start Review to walk through it."}
      {move && (
        <>
          <div className="mb-1 flex items-center gap-2 font-extrabold">
            <ClassIcon k={move.key} />
            <span className="flex-1">{move.san} is {move.key === 'inaccuracy' ? 'an inaccuracy' : move.key === 'miss' ? 'a miss' : move.key === 'best' ? 'best' : move.key === 'great' ? 'a great move' : move.key === 'book' ? 'a book move' : move.key === 'mistake' || move.key === 'blunder' || move.key === 'brilliant' ? `a ${move.key}` : move.key}</span>
            <span className={`rounded px-1.5 text-xs ${move.evalAfter >= 0 ? 'border border-[#ccc] bg-white' : 'bg-[#312e2b] text-white'}`}>{evalText}</span>
          </div>
          {view.mode === 'retry' ? view.feedback ?? `Find a better move for ${names[move.color]}.` : move.text}
        </>
      )}
    </Bubble>
  )

  return (
    <Stage
      top={bar(flipped ? 'w' : 'b')}
      bottom={bar(flipped ? 'b' : 'w')}
      board={
        <>
          <EvalBar cp={move?.evalAfter ?? 20} mate={move?.mateAfter} orientation={orientation} />
          <Board
            fen={fen}
            orientation={orientation}
            arrows={arrows}
            squares={shown ? { [shown.from]: { background: `${CLASSES[shown.key].color}80` }, [shown.to]: { background: `${CLASSES[shown.key].color}b0` } } : {}}
            badge={shown && { square: shown.to, kind: shown.key }}
            movable={view.mode === 'retry' && !view.fen ? move?.color : undefined}
            onMove={retry}
          />
        </>
      }
    >
      {title}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {coach}
        {move && (
          <div className="flex flex-wrap gap-2">
            <button className="btn flex-1" onClick={() => setView({ mode: 'best' })}>★ Best</button>
            {view.mode === 'follow' ? (
              <button className="btn flex-1" disabled={view.step >= followFens.length - 1} onClick={() => setView({ mode: 'follow', step: view.step + 1 })}>
                Next ({view.step}/{followFens.length - 1})
              </button>
            ) : (
              <button className="btn flex-1" disabled={followFens.length < 2} onClick={() => setView({ mode: 'follow', step: 0 })}>Follow-Up</button>
            )}
            {BAD.includes(move.key) && <button className="btn flex-1" onClick={() => setView({ mode: 'retry' })}>↻ Retry</button>}
            <button className="btn flex-1" disabled={!moves.slice(index).some((m) => KEY_MOMENTS.includes(m.key))} onClick={() => go(moves.findIndex((m, i) => i >= index && KEY_MOMENTS.includes(m.key)) + 1)}>Key moment</button>
            {view.mode !== 'move' && <button className="btn flex-1" onClick={() => setView({ mode: 'move' })}>Back</button>}
          </div>
        )}
        {!move && graph}

        {!move && (
          <div className="tile text-sm">
            <div className="grid grid-cols-[1fr_4.5rem_4.5rem] items-center gap-y-1.5 text-center">
              <b className="text-left">Players</b>
              {sides.map(({ c }) => <b key={c} className="truncate text-[#989795]">{names[c]}</b>)}
              <span />
              {sides.map(({ c }) => (
                <span key={c} aria-hidden className={`mx-auto flex h-12 w-12 items-center justify-center rounded border-2 border-[#81b64c] text-3xl ${c === 'w' ? 'bg-[#f8f8f8] text-black' : 'bg-black text-white'}`}>{c === 'w' ? '♔' : '♚'}</span>
              ))}
              <b className="text-left">Accuracy</b>
              {sides.map(({ c, accuracy }) => (
                <span key={c} className={`rounded py-1.5 text-base font-black ${c === 'w' ? 'bg-[#f8f8f8] text-[#312e2b]' : 'bg-[#403e3c] text-white'}`}>{accuracy.toFixed(1)}</span>
              ))}
              {(Object.keys(CLASSES) as ClassKey[]).map((k) => (
                <div key={k} className="contents font-bold">
                  <span className="flex items-center gap-2 text-left"><ClassIcon k={k} /> {CLASSES[k].label}</span>
                  {sides.map(({ c, own }) => (
                    <span key={c} style={{ color: CLASSES[k].color }}>{own.filter((m) => m.key === k).length}</span>
                  ))}
                </div>
              ))}
              <b className="text-left">Game Rating (est.)</b>
              {sides.map(({ c, accuracy }) => (
                <span key={c} className="rounded border border-[#4a4845] py-1 font-black text-white">{estimateRating(accuracy)}</span>
              ))}
              {PHASES.map((phase) => (
                <div key={phase} className="contents font-bold">
                  <span className="text-left">{phase}</span>
                  {sides.map(({ c, own }) => {
                    const part = own.filter((m) => phaseOf(m) === phase)
                    return <span key={c} className="flex justify-center">{part.length ? <ClassIcon k={phaseIcon(gameAccuracy(part))} /> : '–'}</span>
                  })}
                </div>
              ))}
            </div>
          </div>
        )}

        {move && (
          <ol className="tile !px-0 text-sm">
            {Array.from({ length: Math.ceil(n / 2) }, (_, row) => (
              <li key={row} className="grid grid-cols-[3rem_1fr_1fr] px-3 py-0.5 odd:bg-[#2a2926]">
                <span className="font-bold text-[#989795]">{row + 1}.</span>
                {moves.slice(row * 2, row * 2 + 2).map((m) => (
                  <button
                    key={m.ply}
                    ref={index === m.ply + 1 ? current : undefined}
                    aria-current={index === m.ply + 1}
                    onClick={() => go(m.ply + 1)}
                    className={`flex items-center gap-1.5 rounded px-1 font-bold ${index === m.ply + 1 ? 'bg-[#484644] text-white' : ''}`}
                  >
                    {KEY_MOMENTS.includes(m.key) || m.key === 'inaccuracy' || m.key === 'book' ? <ClassIcon k={m.key} size={16} /> : <span className="w-4" />} {m.san}
                  </button>
                ))}
              </li>
            ))}
          </ol>
        )}

        <details className="tile text-sm">
          <summary className="cursor-pointer font-bold text-white">Voice coach</summary>
          <div className="mt-2 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn" onClick={narrate} disabled={!move}><Volume2 size={15} /> Play commentary</button>
              <select aria-label="Voice" value={voiceId} onChange={(e) => setVoiceId(e.target.value)}>
                {VOICES.map(([id, label]) => (
                  <option key={id} value={id}>{label}</option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto-narrate
            </label>
            <label className="flex items-center gap-2">
              Speed
              <input type="range" min={0.8} max={1.4} step={0.1} value={rate} onChange={(e) => setRate(Number(e.target.value))} className="flex-1 accent-[#81b64c]" />
              {rate.toFixed(1)}x
            </label>
            {voice.status === 'ready' && <p className="text-xs text-[#81b64c]">Kokoro voice ready.</p>}
            {voice.status === 'error' && <p className="text-xs text-[#ff6b6b]">Using your device's built-in voice.</p>}
          </div>
        </details>
        {voice.status === 'loading' && (
          <div>
            <p className="text-xs text-[#989795]">Downloading Kokoro-82M voice model... cached offline after first load. Using the browser voice until then.</p>
            <progress className="w-full accent-[#81b64c]" max={100} value={voice.progress} aria-label="Voice model download" />
          </div>
        )}
        {!move && importer}
        {!move && form}
      </div>

      <div className="sticky bottom-0 z-20 space-y-2 bg-[#21201d] p-3">
        {move && <div className="hidden lg:block">{graph}</div>}
        <button className="btn btn-primary btn-big" disabled={index >= n} onClick={() => go(index + 1)}>
          {index === 0 ? 'Start Review' : index >= n ? 'End of game' : 'Next'}
        </button>
        <div className="grid grid-cols-5 gap-2">
          <button className="btn" aria-label="First move" onClick={() => go(0)}><ChevronsLeft size={20} /></button>
          <button className="btn" aria-label="Previous move" onClick={() => go(index - 1)}><ChevronLeft size={20} /></button>
          <button className="btn" aria-label="Next move" onClick={() => go(index + 1)}><ChevronRight size={20} /></button>
          <button className="btn" aria-label="Last move" onClick={() => go(n)}><ChevronsRight size={20} /></button>
          <button className="btn" aria-label="Flip board" onClick={() => setFlipped((f) => !f)}><FlipVertical2 size={18} /></button>
        </div>
      </div>
    </Stage>
  )
}
