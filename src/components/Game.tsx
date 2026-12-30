import { Chess } from 'chess.js'
import { Brain, Copy, Download, FlipVertical2, Pause, Play, RotateCcw, SearchCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Arrow } from 'react-chessboard'
import { botById, botMove, newBotState, type BotMove, type BotState } from '../bots/botsConfig.ts'
import { useStockfishWorker } from '../hooks/useStockfishWorker.ts'
import { fromUci } from '../lib/chess.ts'
import { sanOf } from '../lib/review.ts'
import { play, playMove } from '../lib/sound.ts'
import { Bubble, PanelTitle, PlayerBar, Stage } from './ui.tsx'
import { Board, EvalBar } from './Board.tsx'
import { FishAvatar } from './Lobby.tsx'

type Color = 'w' | 'b'
/** null = the human. */
export type Players = Record<Color, string | null>
type Entry = { color: Color; san: string; note: string }

type Props = { players: Players; active: boolean; onReview: (pgn: string) => void }

export function Game({ players, active, onReview }: Props) {
  const engine = useStockfishWorker()
  const judge = useStockfishWorker()
  const arena = !!players.w && !!players.b
  const human: Color | undefined = arena ? undefined : players.w ? 'b' : 'w'

  const game = useRef(new Chess())
  const states = useRef<Record<Color, BotState>>({ w: newBotState(), b: newBotState() })
  const last = useRef<{ fen: string; uci: string } | null>(null)
  const clock = useRef({ movedAt: 0, took: 0 })

  const [fen, setFen] = useState(() => game.current.fen())
  const [entries, setEntries] = useState<Entry[]>([])
  const [brain, setBrain] = useState<(BotMove & { fen: string; color: Color }) | null>(null)
  const [premove, setPremove] = useState<{ from: string; to: string } | null>(null)
  const [promotion, setPromotion] = useState('q')
  const [paused, setPaused] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [debug, setDebug] = useState(arena)
  const [flipped, setFlipped] = useState(human === 'b')
  const [evaluation, setEvaluation] = useState<{ cp: number; mate?: number }>({ cp: 0 })
  const [error, setError] = useState('')
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [entries])

  const orientation = flipped ? 'black' : 'white'
  const over = game.current.isGameOver()
  const turn = game.current.turn()
  const name = (c: Color) => (players[c] ? botById(players[c]).name : 'You')

  function apply(uci: string, result?: BotMove) {
    const chess = game.current
    const before = chess.fen()
    const color = chess.turn()
    let move
    try {
      move = chess.move(fromUci(uci))
    } catch {
      return false
    }
    const now = performance.now()
    clock.current = { movedAt: now, took: clock.current.movedAt ? now - clock.current.movedAt : 0 }
    last.current = { fen: before, uci }
    if (result?.trap) play('trap')
    else if (result?.note.endsWith('!!')) play('brilliant')
    else playMove(move.san, human ? color === human : color === 'w')
    if (chess.isGameOver()) setTimeout(() => play(!chess.isCheckmate() ? 'draw' : human && color !== human ? 'lose' : 'win'), 300)
    setEntries((e) => [...e, { color, san: move.san, note: result?.note ?? '' }])
    setFen(chess.fen())
    return true
  }

  // Bot turns.
  useEffect(() => {
    const color = game.current.turn()
    const id = players[color]
    if (!id || !active || game.current.isGameOver() || (arena && paused)) return
    let live = true
    const started = performance.now()
    // Bots mutate their state, so work on a copy and keep it only if the move is played.
    const state = { ...states.current[color] }
    botMove(botById(id), { engine, fen, state, last: last.current, waitedMs: clock.current.took })
      .then(async (result) => {
        const wait = (arena ? speed * 1000 : 500) - (performance.now() - started)
        await new Promise((r) => setTimeout(r, Math.max(0, wait)))
        if (!live) return
        states.current[color] = state
        setBrain({ ...result, fen, color })
        apply(result.uci, result)
      })
      .catch((e) => live && setError(String(e.message ?? e)))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, paused, active])

  // Fire the human's queued premove.
  useEffect(() => {
    if (!premove || game.current.turn() !== human) return
    setPremove(null)
    apply(premove.from + premove.to + (isPromotion(premove.from, premove.to) ? promotion : ''))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen])

  useEffect(() => {
    let live = true
    judge.search(fen, { depth: 12 }).then(([line]) => {
      if (!live) return
      const sign = fen.split(' ')[1] === 'w' ? 1 : -1
      if (line) setEvaluation({ cp: line.score * sign, mate: line.mate && line.mate * sign })
      else if (new Chess(fen).isCheckmate()) setEvaluation({ cp: -10000 * sign })
      else setEvaluation({ cp: 0 })
    }, () => {})
    return () => {
      live = false
    }
  }, [fen, judge])

  function isPromotion(from: string, to: string) {
    const piece = game.current.get(from as never)
    return piece?.type === 'p' && (to[1] === '8' || to[1] === '1')
  }

  function onMove(from: string, to: string) {
    if (turn === human) apply(from + to + (isPromotion(from, to) ? promotion : ''))
    else {
      setPremove({ from, to })
      play('premove')
    }
  }

  function reset() {
    game.current = new Chess()
    states.current = { w: newBotState(), b: newBotState() }
    last.current = null
    clock.current = { movedAt: 0, took: 0 }
    setEntries([])
    setBrain(null)
    setPremove(null)
    setError('')
    setEvaluation({ cp: 0 })
    setFen(game.current.fen())
    play('start')
  }

  function pgn() {
    const chess = game.current
    chess.setHeader('Event', 'FishTank Chess')
    chess.setHeader('White', name('w'))
    chess.setHeader('Black', name('b'))
    chess.setHeader('Result', !chess.isGameOver() ? '*' : chess.isCheckmate() ? (chess.turn() === 'w' ? '0-1' : '1-0') : '1/2-1/2')
    return chess.pgn()
  }

  function download() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([pgn()], { type: 'application/x-chess-pgn' }))
    a.download = 'fishtank.pgn'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const arrows: Arrow[] = []
  const lastMove = game.current.history({ verbose: true }).at(-1)
  const squares: Record<string, React.CSSProperties> = {}
  if (lastMove) squares[lastMove.from] = squares[lastMove.to] = { background: 'rgba(255,255,51,0.4)' }
  if (premove) squares[premove.from] = squares[premove.to] = { background: 'rgba(202,52,49,0.7)' }
  // Premovefish's locked-in move, shown translucent while the opponent thinks.
  const waiting: Color = turn === 'w' ? 'b' : 'w'
  const ghost = players[waiting] === 'premovefish' ? states.current[waiting].premove : undefined
  if (debug && ghost) arrows.push({ startSquare: ghost.slice(0, 2), endSquare: ghost.slice(2, 4), color: 'rgba(245,158,11,0.45)' })

  const status = error
    ? error
    : game.current.isCheckmate()
      ? `Checkmate. ${name(turn === 'w' ? 'b' : 'w')} won.`
      : over
        ? 'Draw.'
        : players[turn]
          ? arena && paused ? 'Paused' : `${name(turn)} is thinking…`
          : 'Your move'

  const bar = (c: Color) => (
    <PlayerBar
      avatar={players[c] ? <FishAvatar bot={botById(players[c])} size={40} /> : '🧑'}
      name={name(c)}
      note={states.current[c].elo !== undefined ? String(states.current[c].elo) : undefined}
      fen={fen}
      color={c}
    />
  )
  const speaker = players[brain?.color ?? 'w'] ?? players.w ?? players.b
  const rows = Array.from({ length: Math.ceil(entries.length / 2) }, (_, i) => entries.slice(i * 2, i * 2 + 2))

  return (
    <Stage
      top={bar(flipped ? 'w' : 'b')}
      bottom={bar(flipped ? 'b' : 'w')}
      board={
        <>
          <EvalBar cp={evaluation.cp} mate={evaluation.mate} orientation={orientation} />
          <Board
            fen={fen}
            orientation={orientation}
            arrows={arrows}
            squares={squares}
            movable={over ? undefined : human}
            onMove={onMove}
            onCancel={() => setPremove(null)}
          />
        </>
      }
    >
      <PanelTitle>{arena ? 'Fish vs. Fish' : `vs. ${name(human === 'w' ? 'b' : 'w')}`}</PanelTitle>
      <div className="space-y-2 p-3">
        {speaker && (
          <Bubble avatar={<FishAvatar bot={botById(speaker)} size={56} />}>
            {/* Notes reveal the bot's traps, so they only show with Bot Brain on. */}
            {debug && brain ? brain.note : botById(speaker).gimmick}
          </Bubble>
        )}
        <p role="status" className="text-center font-bold text-white">{status}</p>
        {error && <button className="btn w-full" onClick={() => (setError(''), setFen(game.current.fen()), setPaused(false))}>Dismiss</button>}
      </div>

      <div ref={list} className="max-h-72 min-h-24 flex-1 overflow-y-auto text-sm lg:max-h-none">
        <ol>
          {rows.map((pair, i) => (
            <li key={i} className="grid grid-cols-[3rem_1fr_1fr] px-3 py-1 font-bold odd:bg-[#2a2926]">
              <span className="text-[#989795]">{i + 1}.</span>
              {pair.map((e, j) => (
                <span key={j} title={debug ? e.note : undefined}>{e.san}</span>
              ))}
            </li>
          ))}
        </ol>
      </div>

      {debug && (
        <div className="max-h-44 overflow-y-auto border-t border-[#3c3a37] p-3 text-sm">
          <h3 className="font-bold text-white">Bot Brain</h3>
          {!brain && <p className="text-[#989795]">Waiting for a bot to move.</p>}
          {brain && (
            <>
              <p>
                <b>{name(brain.color)}</b> played {sanOf(brain.fen, brain.uci)}: {brain.note}
              </p>
              {brain.trap && <p className="text-[#f7c631]">Bait swing: +{(brain.trap.swing / 100).toFixed(1)} pawns if the reply is taken.</p>}
              <ol className="mt-1 font-mono text-xs">
                {brain.candidates?.slice(0, 8).map((l) => (
                  <li key={l.move} className={l.move === brain.uci ? 'font-bold text-[#81b64c]' : 'text-[#989795]'}>
                    {sanOf(brain.fen, l.move).padEnd(8)} {l.mate ? `mate ${l.mate}` : (l.score / 100).toFixed(2)}
                  </li>
                ))}
              </ol>
            </>
          )}
          {ghost && <p className="text-[#f59e0b]">Premove locked: {ghost.slice(0, 2)} → {ghost.slice(2, 4)}</p>}
        </div>
      )}

      <div className="space-y-2 bg-[#21201d] p-3">
        {arena ? (
          <label className="flex items-center gap-2 text-sm">
            Delay
            <input type="range" min={0.2} max={3} step={0.1} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="flex-1 accent-[#81b64c]" />
            {speed.toFixed(1)}s
          </label>
        ) : (
          <label className="flex items-center justify-between text-sm">
            Promote to
            <select value={promotion} onChange={(e) => setPromotion(e.target.value)}>
              <option value="q">Queen</option>
              <option value="r">Rook</option>
              <option value="b">Bishop</option>
              <option value="n">Knight</option>
            </select>
          </label>
        )}
        <div className="grid grid-cols-3 gap-2">
          {arena && (
            <button className="btn" onClick={() => setPaused((p) => !p)} disabled={over}>
              {paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Play' : 'Pause'}
            </button>
          )}
          <button className="btn" onClick={reset}><RotateCcw size={15} /> New</button>
          <button className="btn" onClick={() => setFlipped((f) => !f)}><FlipVertical2 size={15} /> Flip</button>
          <button className="btn" aria-pressed={debug} onClick={() => setDebug((d) => !d)}><Brain size={15} /> Brain</button>
          <button className="btn" disabled={!entries.length} onClick={download}><Download size={15} /> PGN</button>
          <button className="btn" disabled={!entries.length} onClick={() => navigator.clipboard.writeText(pgn())}><Copy size={15} /> Copy</button>
        </div>
        <button className="btn btn-primary btn-big" disabled={!entries.length} onClick={() => onReview(pgn())}>
          <SearchCheck size={22} /> Game Review
        </button>
      </div>
    </Stage>
  )
}
