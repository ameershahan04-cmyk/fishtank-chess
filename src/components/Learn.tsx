import { Chess } from 'chess.js'
import { GraduationCap, Lightbulb, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Arrow } from 'react-chessboard'
import { useStockfishWorker } from '../hooks/useStockfishWorker.ts'
import { after, tryMove } from '../lib/chess.ts'
import { DRILLS, LESSONS, type Drill, type Lesson, type Step } from '../lib/lessons.ts'
import { answer, toPuzzle, type Puzzle } from '../lib/puzzles.ts'
import { play, playMove } from '../lib/sound.ts'
import { Board } from './Board.tsx'
import { Bubble, PanelTitle, Stage } from './ui.tsx'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const PRACTICE: Record<Lesson['level'], string> = { Beginner: 'easiest', Intermediate: 'easier', Advanced: 'normal' }
const learned = (id: string) => !!localStorage.getItem(`learned-${id}`)

const asStep = (p: Puzzle): Step => ({ fen: p.fen, text: `A real game position, rated ${p.rating}. Find the best move.`, line: p.solution.map((m) => [m]) })

type Session = {
  lesson?: Lesson
  drill?: Drill
  steps: Step[]
  index: number
  at: number
  fen: string
  note: string
  done: boolean
  busy: boolean
}

export function Learn() {
  const engine = useStockfishWorker()
  const [s, setS] = useState<Session | null>(null)
  const [show, setShow] = useState('')
  const [status, setStatus] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const session = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])

  const begin = (next: Session) => {
    clearTimeout(timer.current)
    setShow('')
    setStatus('')
    setS(next)
  }
  const at = (steps: Step[], index: number) => ({ steps, index, at: 0, fen: steps[index].fen, note: steps[index].text, done: false, busy: false })

  async function practice(lesson: Lesson) {
    const id = ++session.current
    setStatus('Fetching puzzles from Lichess…')
    try {
      const res = await fetch(`https://lichess.org/api/puzzle/batch/${lesson.theme}?nb=8&difficulty=${PRACTICE[lesson.level]}`)
      if (!res.ok) throw new Error('Lichess is busy. Try again in a minute.')
      const steps = (await res.json()).puzzles.map((p: Parameters<typeof toPuzzle>[0]) => asStep(toPuzzle(p)))
      if (id === session.current) begin({ lesson, ...at(steps, 0) })
    } catch (e) {
      if (id === session.current) setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  function openLesson(lesson: Lesson) {
    session.current++
    if (lesson.steps.length) begin({ lesson, ...at(lesson.steps, 0) })
    else void practice(lesson)
  }
  function openDrill(drill: Drill) {
    session.current++
    begin({ drill, steps: [], index: 0, at: 0, fen: drill.fen, note: drill.text, done: false, busy: false })
  }

  function finish(state: Session, note: string) {
    localStorage.setItem(`learned-${(state.lesson ?? state.drill)!.id}`, '1')
    setS({ ...state, note, done: true, busy: false })
    play('win')
  }

  /** The defending side in a drill is the engine. */
  async function defend(state: Session) {
    const id = session.current
    const [line] = await engine.search(state.fen, { multipv: 1, depth: 12 })
    if (id !== session.current || !line) return
    const pos = after(state.fen, line.move)!
    playMove(pos.history()[0], false)
    const drawn = pos.isGameOver()
    setS({ ...state, fen: pos.fen(), busy: false, done: drawn, note: drawn ? 'That is a draw. Try again.' : state.drill!.text })
  }

  function onMove(from: string, to: string) {
    if (!s || s.busy || s.done) return
    if (s.drill) {
      const chess = new Chess(s.fen)
      const move = tryMove(chess, from + to) ?? tryMove(chess, from + to + 'q')
      if (!move) return
      setShow('')
      playMove(move.san)
      const state = { ...s, fen: chess.fen(), busy: true }
      if (chess.isCheckmate()) return finish(state, 'Checkmate. Drill complete!')
      if (chess.isDraw()) return setS({ ...state, done: true, note: chess.isStalemate() ? 'Stalemate: they had no legal move and were not in check. Try again.' : 'That is a draw. Try again.' })
      setS(state)
      void defend(state).catch(() => setStatus('The engine stopped. Restart the drill.'))
      return
    }
    const step = s.steps[s.index]
    if (!new Chess(s.fen).moves({ verbose: true }).some((m) => m.from === from && m.to === to)) return
    const uci = step.line[s.at].map((expected) => answer(s.fen, expected, from, to)).find(Boolean)
    if (!uci) {
      play('mistake')
      return setS({ ...s, note: `Not that one. ${step.text}` })
    }
    setShow('')
    advance(s, uci)
  }

  function advance(state: Session, uci: string) {
    const step = state.steps[state.index]
    const pos = after(state.fen, uci)!
    playMove(pos.history()[0])
    const moved = { ...state, fen: pos.fen(), at: state.at + 1, busy: true }
    const reply = step.line[moved.at]?.[0]
    if (!reply || pos.isCheckmate()) {
      const next = state.index + 1
      if (next >= state.steps.length) return finish(moved, 'Lesson complete!')
      setS({ ...moved, note: 'Correct!' })
      timer.current = setTimeout(() => setS({ ...state, ...at(state.steps, next) }), 900)
      return
    }
    setS(moved)
    timer.current = setTimeout(() => {
      const answered = after(moved.fen, reply)!
      playMove(answered.history()[0], false)
      setS({ ...moved, fen: answered.fen(), at: moved.at + 1, busy: false, note: 'Good. Keep going.' })
    }, 450)
  }

  async function showMe() {
    if (!s) return
    if (!s.drill) return setShow(s.steps[s.index].line[s.at][0])
    const id = session.current
    const [line] = await engine.search(s.fen, { multipv: 1, depth: 16 })
    if (id === session.current && line) setShow(line.move)
  }

  const solver = s ? new Chess(s.steps[s.index]?.fen ?? s.drill!.fen).turn() : 'w'
  const arrows: Arrow[] = show ? [{ startSquare: show.slice(0, 2), endSquare: show.slice(2, 4), color: '#81b64c' }] : []

  return (
    <Stage
      top={<div className="flex h-12 items-center text-sm font-bold text-white">{s && !s.done ? `${solver === 'w' ? 'White' : 'Black'} to move` : ''}</div>}
      bottom={<div className="h-12" />}
      board={<Board fen={s?.fen ?? START} orientation={solver === 'w' ? 'white' : 'black'} arrows={arrows} movable={s && !s.done && !s.busy ? solver : undefined} onMove={onMove} />}
    >
      <PanelTitle><GraduationCap size={22} className="text-[#81b64c]" /> Learn</PanelTitle>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {s && (
          <>
            <Bubble avatar={<span aria-hidden className="text-5xl">🧑‍🏫</span>}>
              <b>{(s.lesson ?? s.drill)!.title}</b>
              {s.lesson && s.index === 0 && s.at === 0 && <p className="mb-1">{s.lesson.intro}</p>}
              <p role="status">{s.note}</p>
              {s.steps.length > 1 && <p className="mt-1 text-xs text-[#6b6966]">{s.index + 1} of {s.steps.length}</p>}
            </Bubble>
            <div className="grid grid-cols-3 gap-2">
              <button className="btn" disabled={s.done || s.busy} onClick={() => void showMe()}><Lightbulb size={15} /> Show me</button>
              <button className="btn" onClick={() => (s.drill ? openDrill(s.drill) : (session.current++, begin({ lesson: s.lesson, ...at(s.steps, s.index) })))}><RotateCcw size={15} /> Retry</button>
              <button className="btn" onClick={() => (session.current++, clearTimeout(timer.current), setS(null), setShow(''))}>All lessons</button>
            </div>
            {s.done && s.lesson?.theme && <button className="btn btn-primary btn-big" onClick={() => void practice(s.lesson!)}>Practice with real puzzles</button>}
          </>
        )}
        {status && <p role="status" className="text-center text-sm">{status}</p>}
        {!s && (
          <>
            {(['Beginner', 'Intermediate', 'Advanced'] as const).map((level) => (
              <section key={level} className="tile">
                <h3 className="mb-2 font-bold text-white">{level}</h3>
                {LESSONS.filter((l) => l.level === level).map((l) => (
                  <button key={l.id} className="btn mb-1 w-full !justify-between" onClick={() => openLesson(l)}>
                    {l.title} <span className="text-[#81b64c]">{learned(l.id) ? '✓' : ''}</span>
                  </button>
                ))}
              </section>
            ))}
            <section className="tile">
              <h3 className="mb-2 font-bold text-white">Checkmate drills</h3>
              {DRILLS.map((d) => (
                <button key={d.id} className="btn mb-1 w-full !justify-between" onClick={() => openDrill(d)}>
                  {d.title} <span className="text-[#81b64c]">{learned(d.id) ? '✓' : ''}</span>
                </button>
              ))}
            </section>
          </>
        )}
      </div>
    </Stage>
  )
}
