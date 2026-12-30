import { Bot, Globe, GraduationCap, Puzzle, SearchCheck, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { THEMES } from './components/Board.tsx'
import { Finder } from './components/Finder.tsx'
import { Learn } from './components/Learn.tsx'
import { Puzzles } from './components/Puzzles.tsx'
import { Lichess } from './components/Lichess.tsx'
import { Game, type Players } from './components/Game.tsx'
import { Lobby, type Side } from './components/Lobby.tsx'
import { Review } from './components/Review.tsx'
import { finishSignIn } from './lib/lichess.ts'
import { isMuted, play, setMuted } from './lib/sound.ts'

type Screen = { at: 'lobby' } | { at: 'game' } | { at: 'lichess' } | { at: 'finder' } | { at: 'puzzles' } | { at: 'learn' } | { at: 'review'; pgn: string; ply?: number }

export default function App() {
  const [screen, setScreen] = useState<Screen>({ at: 'lobby' })
  // Kept so returning from a review does not lose the game.
  const [game, setGame] = useState<{ players: Players; key: number } | null>(null)
  const [muted, setMute] = useState(isMuted)
  // A live Lichess game locks every screen with an engine on it.
  const [live, setLive] = useState(false)
  const [finderOpened, setFinderOpened] = useState(false)
  // An unfinished game against a bot locks Game Review and the finder.
  const [playing, setPlaying] = useState(false)
  const [theme, setTheme] = useState(() => localStorage.getItem('board-theme') ?? 'Green')

  useEffect(() => {
    void finishSignIn().then((redirected) => redirected && setScreen({ at: 'lichess' }))
  }, [])

  const startGame = (players: Players) => {
    setGame({ players, key: Date.now() })
    setScreen({ at: 'game' })
    play('start')
  }
  const playBot = (bot: string, side: Side) => {
    const color = side === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : side
    startGame(color === 'white' ? { w: null, b: bot } : { w: bot, b: null })
  }

  const nav = (label: string, icon: React.ReactNode, active: boolean, onClick: () => void, locked = false) => (
    <button
      aria-current={active ? 'page' : undefined}
      disabled={(live || locked) && !active}
      title={locked ? 'Finish or resign your game first' : undefined}
      onClick={onClick}
      className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-bold transition-colors aria-[current=page]:shadow-[inset_0_-3px_0_#81b64c] lg:aria-[current=page]:shadow-[inset_3px_0_0_#81b64c] hover:bg-[#3c3a37] hover:text-white ${active ? 'bg-[#3c3a37] text-white' : ''}`}
    >
      {icon} {label}
    </button>
  )

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <nav className="flex min-w-0 shrink-0 gap-1 overflow-x-auto bg-[#262522] p-2 lg:w-40 lg:flex-col lg:overflow-visible">
        <h1 className="shrink-0 px-2 py-1 text-xl font-black text-white lg:mb-3">🐟<span className="hidden sm:inline"> Fish</span><span className="hidden text-[#81b64c] sm:inline">Tank</span></h1>
        {nav('Play Bots', <Bot size={20} className="text-[#81b64c]" />, screen.at === 'lobby', () => setScreen({ at: 'lobby' }))}
        {game && nav('My Game', <span aria-hidden>♟</span>, screen.at === 'game', () => setScreen({ at: 'game' }))}
        {nav('Learn', <GraduationCap size={20} className="text-[#81b64c]" />, screen.at === 'learn', () => setScreen({ at: 'learn' }))}
        {nav('Puzzles', <Puzzle size={20} className="text-[#e58f2a]" />, screen.at === 'puzzles', () => setScreen({ at: 'puzzles' }))}
        {nav('Play Lichess', <Globe size={20} />, screen.at === 'lichess', () => setScreen({ at: 'lichess' }))}
        {nav('Brilliant Finder', <Sparkles size={20} className="text-[#1baca6]" />, screen.at === 'finder', () => (setFinderOpened(true), setScreen({ at: 'finder' })), playing)}
        {nav('Game Review', <SearchCheck size={20} className="text-[#f7c631]" />, screen.at === 'review', () => setScreen({ at: 'review', pgn: '' }), playing)}
        <select aria-label="Board theme" className="ml-auto shrink-0 lg:mt-auto lg:ml-0" value={theme} onChange={(e) => (localStorage.setItem('board-theme', e.target.value), setTheme(e.target.value))}>
          {Object.keys(THEMES).map((t) => (
            <option key={t} value={t}>{t} board</option>
          ))}
        </select>
        <button
          className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm hover:bg-[#3c3a37]"
          aria-pressed={muted}
          onClick={() => {
            setMuted(!muted)
            setMute(!muted)
          }}
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />} {muted ? 'Sound off' : 'Sound on'}
        </button>
      </nav>
      {screen.at === 'lobby' && <Lobby onPlay={playBot} onArena={(w, b) => startGame({ w, b })} />}
      {game && !live && (
        <div hidden={screen.at !== 'game'} className={screen.at === 'game' ? 'flex min-w-0 flex-1' : ''}>
          <Game key={game.key} players={game.players} active={screen.at === 'game'} onReview={(pgn) => setScreen({ at: 'review', pgn })} onLive={setPlaying} />
        </div>
      )}
      {screen.at === 'learn' && <Learn />}
      {screen.at === 'puzzles' && <Puzzles />}
      {screen.at === 'lichess' && <Lichess onLive={setLive} onReview={(pgn) => setScreen({ at: 'review', pgn })} />}
      {/* Stays mounted once opened, so a scan and its results survive opening a game. */}
      {finderOpened && !live && !playing && (
        <div hidden={screen.at !== 'finder'} className={screen.at === 'finder' ? 'flex min-w-0 flex-1' : ''}>
          <Finder onOpen={(pgn, ply) => setScreen({ at: 'review', pgn, ply })} />
        </div>
      )}
      {screen.at === 'review' && <Review initialPgn={screen.pgn} initialPly={screen.ply} />}
    </div>
  )
}
