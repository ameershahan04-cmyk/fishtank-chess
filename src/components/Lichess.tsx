import { Chess } from 'chess.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { usePremoves } from '../hooks/usePremoves.ts'
import { api, readLines, signIn, signOut, token } from '../lib/lichess.ts'
import { tryMove } from '../lib/chess.ts'
import { play, playMove } from '../lib/sound.ts'
import { Board } from './Board.tsx'
import { PanelTitle, PlayerBar, Stage } from './ui.tsx'

// The Board API only allows Rapid and slower for seeks.
const TIMES = [[10, 0], [10, 5], [15, 10], [30, 0], [30, 20]]

type Player = { name?: string; rating?: number; aiLevel?: number }
type State = { moves: string; wtime: number; btime: number; status: string; winner?: 'white' | 'black'; wdraw?: boolean; bdraw?: boolean }
type Live = { id: string; color: 'w' | 'b'; white: Player; black: Player; state: State; at: number }

const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`
const playing = (s: State) => s.status === 'created' || s.status === 'started'

type Props = { onLive: (live: boolean) => void; onReview: (pgn: string) => void }

export function Lichess({ onLive, onReview }: Props) {
  const [signedIn, setSignedIn] = useState(() => !!token())
  const [me, setMe] = useState('')
  const [time, setTime] = useState(0)
  const [rated, setRated] = useState(false)
  const [seeking, setSeeking] = useState(false)
  const [live, setLive] = useState<Live | null>(null)
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now())
  const seek = useRef<AbortController | null>(null)
  const current = useRef('')
  const plies = useRef(0)

  const fail = useCallback((e: unknown) => {
    if (e instanceof Error && e.name === 'AbortError') return
    setError(e instanceof Error ? e.message : String(e))
    setSignedIn(!!token())
  }, [])

  const watch = useCallback(
    async (id: string, username: string, signal: AbortSignal) => {
      current.current = id
      plies.current = -1
      const res = await api(`/api/board/game/stream/${id}`, { signal })
      await readLines(res, (event) => {
        const state: State | undefined = event.type === 'gameFull' ? event.state : event.type === 'gameState' ? event : undefined
        if (!state) return
        const played = state.moves ? state.moves.split(' ') : []
        if (plies.current >= 0 && played.length > plies.current) {
          const chess = new Chess()
          const last = played.map((u) => tryMove(chess, u)).pop()
          if (last) playMove(last.san)
        }
        plies.current = played.length
        setLive((old) => {
          if (event.type !== 'gameFull') return old && { ...old, state, at: Date.now() }
          const color = event.black.name?.toLowerCase() === username.toLowerCase() ? 'b' : 'w'
          return { id, color, white: event.white, black: event.black, state, at: Date.now() }
        })
      })
    },
    [],
  )

  // One event stream announces games, including one already in progress after a reload.
  useEffect(() => {
    if (!signedIn) return
    const abort = new AbortController()
    const { signal } = abort
    void (async () => {
      const account = await (await api('/api/account', { signal })).json()
      setMe(account.username)
      await readLines(await api('/api/stream/event', { signal }), (event) => {
        const game = event.game
        if (event.type !== 'gameStart' || game.speed === 'correspondence' || game.compat?.board === false || current.current === game.gameId) return
        seek.current?.abort()
        setSeeking(false)
        setError('')
        play('start')
        watch(game.gameId, account.username, signal).catch(fail)
      })
    })().catch(fail)
    return () => {
      abort.abort()
      seek.current?.abort()
      current.current = ''
    }
  }, [signedIn, watch, fail])

  const active = !!live && playing(live.state)
  useEffect(() => {
    onLive(active)
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [active, onLive])
  useEffect(() => () => onLive(false), [onLive])

  const chess = new Chess()
  const history = live?.state.moves ? live.state.moves.split(' ').map((u) => tryMove(chess, u)) : []
  const myTurn = active && chess.turn() === live.color

  async function findGame() {
    setError('')
    setLive(null)
    setSeeking(true)
    const run = (seek.current = new AbortController())
    try {
      const [minutes, increment] = TIMES[time]
      const res = await api('/api/board/seek', { method: 'POST', signal: run.signal, body: new URLSearchParams({ time: String(minutes), increment: String(increment), rated: String(rated) }) })
      // The seek lasts as long as this response stays open.
      await res.text()
    } catch (e) {
      fail(e)
    }
    if (seek.current === run) setSeeking(false)
  }

  const act = (path: string) => api(`/api/board/game/${live!.id}/${path}`, { method: 'POST' }).then(() => setError(''), fail)

  function onMove(from: string, to: string) {
    const uci = from + to
    const move = tryMove(new Chess(chess.fen()), uci) ?? tryMove(new Chess(chess.fen()), uci + 'q')
    // shortcut: always promotes to a queen; add a picker if underpromotion matters.
    if (move) void act(`move/${from}${to}${move.promotion ?? ''}`)
    return !!move
  }
  const premoves = usePremoves(chess.fen(), myTurn, onMove)
  useEffect(() => premoves.clear(), [live?.id, active])

  function review() {
    const name = (p: Player) => p.name ?? `Stockfish level ${p.aiLevel}`
    chess.setHeader('White', name(live!.white))
    chess.setHeader('Black', name(live!.black))
    onReview(chess.pgn())
  }

  const color = live?.color ?? 'w'
  const bar = (c: 'w' | 'b') => {
    const player = c === 'w' ? live?.white : live?.black
    const left = live ? (c === 'w' ? live.state.wtime : live.state.btime) : 0
    // The clocks only run once both sides have moved.
    const ticking = active && history.length >= 2 && chess.turn() === c ? now - live.at : 0
    return (
      <div className="flex items-center justify-between gap-2">
        <PlayerBar avatar={c === 'w' ? '♔' : '♚'} name={player?.name ?? (c === color ? me || 'You' : 'Opponent')} note={player?.rating ? String(player.rating) : undefined} fen={chess.fen()} color={c} />
        {live && <span className={`rounded px-3 py-1 font-mono text-xl font-bold ${chess.turn() === c && active ? 'bg-white text-black' : 'bg-[#262522]'}`}>{clock(Math.max(0, left - ticking))}</span>}
      </div>
    )
  }
  const last = history[history.length - 1]
  const status = !live
    ? ''
    : active
      ? myTurn ? 'Your move.' : 'Waiting for your opponent.'
      : live.state.winner ? `${live.state.winner === 'white' ? 'White' : 'Black'} wins (${live.state.status}).` : `Game over: ${live.state.status}.`
  const drawOffered = live && (color === 'w' ? live.state.bdraw : live.state.wdraw)

  return (
    <Stage
      top={bar(color === 'w' ? 'b' : 'w')}
      bottom={bar(color)}
      board={
        <Board
          fen={premoves.shown}
          orientation={color === 'w' ? 'white' : 'black'}
          squares={last ? { [last.from]: { background: 'rgba(255,255,51,0.5)' }, [last.to]: { background: 'rgba(255,255,51,0.5)' }, ...premoves.squares } : premoves.squares}
          movable={active ? color : undefined}
          onMove={(from, to) => void (myTurn && !premoves.queue.length ? onMove(from, to) : premoves.add(from, to))}
          onCancel={premoves.clear}
        />
      }
    >
      <PanelTitle>Play on Lichess</PanelTitle>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {!signedIn && (
          <>
            <p className="text-sm">Sign in on lichess.org to play real people from here. This site only asks for permission to play games, and never sees your password.</p>
            <button className="btn btn-primary btn-big" onClick={() => void signIn()}>Sign in with Lichess</button>
          </>
        )}
        {signedIn && !active && (
          <>
            <p className="text-sm">Signed in as <b className="text-white">{me || '…'}</b></p>
            <div className="grid grid-cols-3 gap-2">
              {TIMES.map(([m, inc], i) => (
                <button key={i} className={`btn ${time === i ? '!bg-[#81b64c] !text-white' : ''}`} aria-pressed={time === i} onClick={() => setTime(i)}>{m}+{inc}</button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rated} onChange={(e) => setRated(e.target.checked)} /> Rated</label>
            {seeking ? (
              <button className="btn btn-big" onClick={() => (seek.current?.abort(), setSeeking(false))}>Searching… tap to cancel</button>
            ) : (
              <button className="btn btn-primary btn-big" onClick={() => void findGame()}>Find game</button>
            )}
            {live && history.length > 1 && <button className="btn btn-big" onClick={review}>Game Review</button>}
            <button className="btn w-full" onClick={() => void signOut().then(() => (setSignedIn(false), setLive(null)))}>Sign out</button>
          </>
        )}
        {status && <p role="status" className="text-center font-bold text-white">{status}</p>}
        {error && <p role="alert" className="text-sm text-[#ff6b6b]">{error}</p>}
        {active && (
          <>
            <p className="text-xs text-[#989795]">Engine help is against Lichess rules, so analysis is locked until this game ends.</p>
            {premoves.queue.length > 0 && <button className="btn w-full !bg-[#eb6150] !text-white" onClick={premoves.clear}>Cancel premoves ({premoves.queue.length})</button>}
            {drawOffered && <p className="font-bold text-[#f7c631]">Your opponent offers a draw.</p>}
            <div className="grid grid-cols-2 gap-2">
              <button className="btn" onClick={() => void act('draw/yes')}>{drawOffered ? 'Accept draw' : 'Offer draw'}</button>
              {history.length < 2 ? <button className="btn" onClick={() => void act('abort')}>Abort</button> : <button className="btn" onClick={() => confirm('Resign this game?') && void act('resign')}>Resign</button>}
            </div>
          </>
        )}
        <ol className="text-sm font-bold">
          {Array.from({ length: Math.ceil(history.length / 2) }, (_, row) => (
            <li key={row} className="grid grid-cols-[3rem_1fr_1fr] px-2 py-0.5 odd:bg-[#2a2926]">
              <span className="text-[#989795]">{row + 1}.</span>
              {history.slice(row * 2, row * 2 + 2).map((m, i) => <span key={i}>{m?.san}</span>)}
            </li>
          ))}
        </ol>
      </div>
    </Stage>
  )
}
