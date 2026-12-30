import { Bot as BotIcon } from 'lucide-react'
import { useState } from 'react'
import { botById, BOTS, type Bot, type Category } from '../bots/botsConfig.ts'
import { Board } from './Board.tsx'
import { Bubble, PanelTitle, PlayerBar, Stage } from './ui.tsx'

export type Side = 'white' | 'black' | 'random'

export function FishAvatar({ bot, size = 56 }: { bot: Bot; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={bot.name} className="shrink-0">
      <path d="M44 32 62 18v28Z" fill={bot.color} opacity="0.8" />
      <ellipse cx="28" cy="34" rx="24" ry="19" fill={bot.color} />
      <circle cx="17" cy="29" r="6" fill="white" />
      <circle cx="16" cy="29" r="3" fill="#111" />
      <path d="M6 40q5 4 10 1" stroke="#111" strokeWidth="2" fill="none" strokeLinecap="round" />
      <text x="34" y="24" fontSize="22" textAnchor="middle">{bot.emoji}</text>
    </svg>
  )
}

const FILTERS: [Category | 'all', string][] = [
  ['all', 'All'],
  ['tactical', 'Tactical/Tricky'],
  ['chaos', 'Chaos/RNG'],
  ['eval', 'Eval Manipulation'],
]
const GROUPS: [string, (b: Bot) => boolean][] = [
  ['Headliners', (b) => !!b.headliner],
  ['Tactical/Tricky', (b) => !b.headliner && b.category === 'tactical'],
  ['Chaos/RNG', (b) => !b.headliner && b.category === 'chaos'],
  ['Eval Manipulation', (b) => !b.headliner && b.category === 'eval'],
]
const LEVEL_COLOR = { Easy: '#81b64c', Medium: '#f7c631', Hard: '#e58f2a', Brutal: '#ca3431', Chaos: '#a855f7' }
const PRESETS = [
  ['trickyfish', 'premovefish'],
  ['trickyfish', 'brilliantfish'],
  ['brilliantfish', 'premovefish'],
  ['trickyfish', 'drawfish'],
]
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

type Props = {
  onPlay: (bot: string, side: Side) => void
  onArena: (white: string, black: string) => void
}

export function Lobby({ onPlay, onArena }: Props) {
  const [tab, setTab] = useState<'you' | 'arena'>('you')
  const [filter, setFilter] = useState<Category | 'all'>('all')
  const [side, setSide] = useState<Side>('white')
  const [picked, setPicked] = useState('trickyfish')
  const [white, setWhite] = useState('trickyfish')
  const [black, setBlack] = useState('premovefish')
  const bot = botById(picked)
  const arena = tab === 'arena'
  const topBot = arena ? botById(side === 'black' ? white : black) : bot
  const bottomBot = arena ? botById(side === 'black' ? black : white) : null

  const select = (value: string, set: (v: string) => void, label: string) => (
    <label className="flex items-center justify-between gap-2 text-sm font-bold">
      {label}
      <select className="w-56" value={value} onChange={(e) => set(e.target.value)}>
        {BOTS.map((b) => (
          <option key={b.id} value={b.id}>{b.name}</option>
        ))}
      </select>
    </label>
  )

  return (
    <Stage
      top={<PlayerBar avatar={<FishAvatar bot={topBot} size={40} />} name={topBot.name} note={topBot.level} />}
      bottom={<PlayerBar avatar={bottomBot ? <FishAvatar bot={bottomBot} size={40} /> : '🧑'} name={bottomBot?.name ?? 'You'} />}
      board={<Board fen={START} orientation={side === 'black' ? 'black' : 'white'} />}
    >
      <PanelTitle><BotIcon size={22} className="text-[#81b64c]" /> Play Bots</PanelTitle>
      <div role="tablist" className="grid grid-cols-2 bg-[#21201d] text-sm font-bold">
        {([['you', 'Vs. You'], ['arena', 'Fish vs. Fish']] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`border-b-4 py-2 ${tab === id ? 'border-[#81b64c] text-white' : 'border-transparent'}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {arena ? (
        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          {select(white, setWhite, 'White')}
          {select(black, setBlack, 'Black')}
          <p className="pt-2 text-xs font-bold uppercase text-[#989795]">Classic matchups</p>
          {PRESETS.map(([w, b]) => (
            <button key={w + b} className="btn w-full !justify-between" onClick={() => onArena(w, b)}>
              <FishAvatar bot={botById(w)} size={32} />
              {botById(w).name} vs. {botById(b).name}
              <FishAvatar bot={botById(b)} size={32} />
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="space-y-2 p-3 pb-0">
            <Bubble avatar={<FishAvatar bot={bot} size={72} />}>
              <b>{bot.name}</b>{' '}
              <span className="rounded px-1.5 text-xs font-bold text-black" style={{ background: LEVEL_COLOR[bot.level] }}>{bot.level}</span>
              <p>{bot.gimmick}</p>
              <p className="mt-1 text-xs text-[#6b6966]"><b>How to beat it:</b> {bot.beat}</p>
            </Bubble>
            <div className="flex flex-wrap gap-1">
              {FILTERS.map(([id, label]) => (
                <button key={id} aria-pressed={filter === id} className={`rounded-full px-2.5 py-1 text-xs font-bold ${filter === id ? 'bg-[#81b64c] text-white' : 'bg-[#3c3a37]'}`} onClick={() => setFilter(id)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
            {GROUPS.map(([title, member]) => {
              const bots = BOTS.filter((b) => member(b) && (filter === 'all' || b.category === filter))
              if (!bots.length) return null
              return (
                <section key={title} className="tile">
                  <h3 className="mb-2 text-sm font-bold text-white">{title} <span className="font-normal text-[#989795]">{bots.length}</span></h3>
                  <div className="grid grid-cols-4 gap-1">
                    {bots.map((b) => (
                      <button
                        key={b.id}
                        aria-pressed={picked === b.id}
                        onClick={() => setPicked(b.id)}
                        className={`flex flex-col items-center rounded-md border-2 p-1 text-[10px] leading-tight hover:bg-[#3c3a37] ${picked === b.id ? 'border-[#81b64c] bg-[#3c3a37] text-white' : 'border-transparent'}`}
                      >
                        <FishAvatar bot={b} size={52} />
                        {b.name}{localStorage.getItem(`beat-${b.id}`) && <span title="You have beaten this bot"> 👑</span>}
                      </button>
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
        </>
      )}

      <div className="space-y-2 bg-[#21201d] p-3">
        {!arena && (
          <div className="flex justify-center gap-2">
            {([['white', '♔', 'White'], ['random', '?', 'Random'], ['black', '♚', 'Black']] as const).map(([id, glyph, label]) => (
              <button key={id} aria-label={`Play as ${label}`} title={label} aria-pressed={side === id} onClick={() => setSide(id)} className={`h-11 w-11 rounded-md border-2 text-2xl font-bold ${side === id ? 'border-[#81b64c]' : 'border-transparent'} ${id === 'white' ? 'bg-[#f8f8f8] text-black' : id === 'black' ? 'bg-black text-white' : 'bg-[#3c3a37]'}`}>
                {glyph}
              </button>
            ))}
          </div>
        )}
        <button className="btn btn-primary btn-big" onClick={() => (arena ? onArena(white, black) : onPlay(picked, side))}>
          {arena ? 'Watch' : 'Play'}
        </button>
      </div>
    </Stage>
  )
}
