import { Chess } from 'chess.js'
import { Puzzle as PuzzleIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { after } from '../lib/chess.ts'
import { answer, loadRamp, MODES, stormBonus, type Mode, type Puzzle } from '../lib/puzzles.ts'
import { play, playMove } from '../lib/sound.ts'
import { Board } from './Board.tsx'
import { PanelTitle, Stage } from './ui.tsx'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const best = (mode: Mode) => Number(localStorage.getItem(`puzzle-best-${mode}`) ?? 0)
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

type Run = {
  mode: Mode
  index: number
  step: number
  fen: string
  last: [string, string]
  score: number
  combo: number
  deadline: number
  skipped: boolean
  /** Waiting for the reply or the next puzzle. */
  busy: boolean
  done: { puzzle: Puzzle; ok: boolean }[]
  over: boolean
}

const show = (p: Puzzle) => ({ step: 0, fen: p.fen, last: p.last, busy: false })

export function Puzzles() {
  const [mode, setMode] = useState<Mode>('rush3')
  const [run, setRun] = useState<Run | null>(null)
  const [status, setStatus] = useState('')
  const [now, setNow] = useState(Date.now())
  const [ready, setReady] = useState(0)
  const puzzles = useRef<Puzzle[]>([])
  const abort = useRef<AbortController | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const stop = () => {
    abort.current?.abort()
    clearTimeout(timer.current)
  }
  useEffect(() => stop, [])

  const active = !!run && !run.over
  const left = run?.deadline ? Math.max(0, Math.ceil((run.deadline - now) / 1000)) : 0
  const lives = run ? MODES[run.mode].lives - run.done.filter((d) => !d.ok).length : 0

  function finish(state: Run) {
    clearTimeout(timer.current)
    if (state.score > best(state.mode)) localStorage.setItem(`puzzle-best-${state.mode}`, String(state.score))
    setRun({ ...state, busy: false, over: true })
    play('win')
  }

  useEffect(() => {
    if (!active || !run.deadline) return
    const tick = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(tick)
  }, [active, run?.deadline])
  useEffect(() => {
    if (active && run.deadline && now >= run.deadline) finish(run)
  }, [now])

  async function start() {
    stop()
    const controller = (abort.current = new AbortController())
    puzzles.current = []
    setRun(null)
    setReady(0)
    setStatus('Fetching puzzles from Lichess…')
    let begun = false
    try {
      await loadRamp((batch) => {
        puzzles.current.push(...batch)
        setReady(puzzles.current.length)
        if (begun) return
        begun = true
        const { seconds } = MODES[mode]
        setStatus('')
        setNow(Date.now())
        setRun({ mode, index: 0, ...show(puzzles.current[0]), score: 0, combo: 0, deadline: seconds ? Date.now() + seconds * 1000 : 0, skipped: false, done: [], over: false })
        play('start')
      }, controller.signal)
    } catch (e) {
      if (!controller.signal.aborted && !begun) setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  /** Records the result and moves on, after a moment to see the board. */
  function complete(state: Run, ok: boolean, delay: number) {
    const puzzle = puzzles.current[state.index]
    const next: Run = { ...state, busy: true, score: state.score + (ok ? 1 : 0), done: [...state.done, { puzzle, ok }] }
    setRun(next)
    const out = next.done.filter((d) => !d.ok).length >= MODES[next.mode].lives
    timer.current = setTimeout(() => {
      const upcoming = puzzles.current[next.index + 1]
      if (out || !upcoming) finish(next)
      else setRun({ ...next, index: next.index + 1, ...show(upcoming) })
    }, delay)
  }

  /** Plays the solver's correct move, then the reply. */
  function advance(state: Run, uci: string) {
    const puzzle = puzzles.current[state.index]
    const pos = after(state.fen, uci) ?? after(state.fen, uci + 'q')!
    const move = pos.history({ verbose: true })[0]
    playMove(move.san)
    const combo = state.combo + 1
    const bonus = state.mode === 'storm' ? stormBonus(combo) : 0
    const moved: Run = { ...state, fen: pos.fen(), last: [move.from, move.to], combo, deadline: state.deadline + bonus * 1000, step: state.step + 1, busy: true }
    const reply = puzzle.solution[moved.step]
    if (!reply || pos.isCheckmate()) return complete(moved, true, 350)
    setRun(moved)
    timer.current = setTimeout(() => {
      const answered = after(moved.fen, reply)!
      const m = answered.history({ verbose: true })[0]
      playMove(m.san, false)
      setRun({ ...moved, fen: answered.fen(), last: [m.from, m.to], step: moved.step + 1, busy: false })
    }, 300)
  }

  function onMove(from: string, to: string) {
    if (!run || run.busy || run.over) return
    const chess = new Chess(run.fen)
    if (!chess.moves({ square: from as 'a1', verbose: true }).some((m) => m.to === to)) return
    const uci = answer(run.fen, puzzles.current[run.index].solution[run.step], from, to)
    if (uci) return advance(run, uci)
    play('blunder')
    complete({ ...run, combo: 0, last: [from, to], deadline: run.mode === 'storm' ? run.deadline - 10000 : run.deadline }, false, 800)
  }

  const puzzle = run ? puzzles.current[run.index] : undefined
  const solver = puzzle ? new Chess(puzzle.fen).turn() : 'w'
  const lastResult = run?.busy ? run.done.at(-1) : undefined
  const mark = lastResult && lastResult.puzzle === puzzle ? (lastResult.ok ? 'rgba(129,182,76,0.75)' : 'rgba(250,65,45,0.75)') : 'rgba(255,255,51,0.5)'

  const tally = run && (
    <div className="flex flex-wrap gap-1">
      {run.done.map(({ puzzle: p, ok }) => (
        <a key={p.id} href={`https://lichess.org/training/${p.id}`} target="_blank" rel="noreferrer" title={`Rated ${p.rating}. Open on Lichess.`} aria-label={`${ok ? 'Solved' : 'Missed'} puzzle rated ${p.rating}`} className={`flex w-10 flex-col items-center rounded py-0.5 text-xs font-bold text-white ${ok ? 'bg-[#81b64c]' : 'bg-[#fa412d]'}`}>
          {ok ? '✓' : '✗'}
          <span className="font-normal">{p.rating}</span>
        </a>
      ))}
    </div>
  )

  return (
    <Stage
      top={<div className="flex h-12 items-center text-sm font-bold text-white">{active ? `${solver === 'w' ? 'White' : 'Black'} to move` : ''}</div>}
      bottom={<div className="h-12" />}
      board={
        <Board
          fen={run?.fen ?? START}
          orientation={solver === 'w' ? 'white' : 'black'}
          squares={run ? Object.fromEntries(run.last.map((s) => [s, { background: mark }])) : {}}
          movable={active && !run.busy ? solver : undefined}
          onMove={onMove}
        />
      }
    >
      <PanelTitle><PuzzleIcon size={22} className="text-[#e58f2a]" /> Puzzles</PanelTitle>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {active ? (
          <>
            <div className="tile grid grid-cols-2 text-center">
              <div>
                <div className="text-4xl font-black text-white">{run.score}</div>
                <div className="text-xs">solved</div>
              </div>
              <div>
                <div className={`font-mono text-4xl font-bold ${run.deadline && left <= 10 ? 'text-[#fa412d]' : 'text-white'}`}>{run.deadline ? clock(left) : '∞'}</div>
                <div className="text-xs">{run.mode === 'storm' ? `combo ${run.combo}` : run.mode === 'streak' ? `rating ${puzzle!.rating}` : `${'✗'.repeat(3 - lives)}${'○'.repeat(lives)} strikes`}</div>
              </div>
            </div>
            {run.mode === 'streak' && (
              <button className="btn w-full" disabled={run.skipped || run.busy} onClick={() => advance({ ...run, skipped: true }, puzzle!.solution[run.step])}>
                {run.skipped ? 'Skip used' : 'Skip this move'}
              </button>
            )}
            <button className="btn w-full" onClick={() => (abort.current?.abort(), finish(run))}>End run</button>
          </>
        ) : (
          <>
            {run && (
              <div className="tile text-center" role="status">
                <div className="text-5xl font-black text-white">{run.score}</div>
                <p className="text-sm">solved in {MODES[run.mode].name}. Best: {best(run.mode)}</p>
              </div>
            )}
            {['Chess.com style', 'Lichess style'].map((site) => (
              <section key={site}>
                <h3 className="mb-1 text-xs font-bold uppercase text-[#989795]">{site}</h3>
                <div className="space-y-1">
                  {(Object.keys(MODES) as Mode[]).filter((k) => MODES[k].site === site).map((k) => (
                    <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)} className={`block w-full rounded-md border-2 bg-[#21201d] px-3 py-2 text-left ${mode === k ? 'border-[#81b64c]' : 'border-transparent'}`}>
                      <span className="flex justify-between font-bold text-white">{MODES[k].name}<span className="font-normal text-[#989795]">best {best(k)}</span></span>
                      <span className="text-xs">{MODES[k].rules}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
            {status && <p role="status" className="text-center text-sm">{status}</p>}
          </>
        )}
        {tally}
        {!active && <p className="text-xs text-[#989795]">Puzzles from the Lichess puzzle database (CC0). Fan version, not affiliated with Chess.com or Lichess.</p>}
      </div>
      {!active && (
        <div className="bg-[#21201d] p-3">
          <button className="btn btn-primary btn-big" onClick={() => void start()}>{run ? 'Play again' : 'Start'}</button>
        </div>
      )}
      <span className="sr-only">{ready} puzzles loaded</span>
    </Stage>
  )
}
