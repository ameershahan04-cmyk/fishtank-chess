import { Chess } from 'chess.js'
import { BookOpen, Check, Star, ThumbsUp, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { material } from '../lib/chess.ts'
import { CLASSES, type ClassKey } from '../lib/review.ts'

const GLYPH: Record<ClassKey, ReactNode> = {
  brilliant: '!!',
  great: '!',
  best: <Star size="62%" fill="currentColor" />,
  excellent: <ThumbsUp size="60%" fill="currentColor" />,
  good: <Check size="65%" strokeWidth={4} />,
  book: <BookOpen size="62%" strokeWidth={3} />,
  tricky: '!?',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
  miss: <X size="65%" strokeWidth={4} />,
}

export function ClassIcon({ k, size = 20 }: { k: ClassKey; size?: number }) {
  return (
    <span
      title={CLASSES[k].label}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-black leading-none text-white"
      style={{ width: size, height: size, fontSize: size * 0.55, background: CLASSES[k].color }}
    >
      {GLYPH[k]}
    </span>
  )
}

/** Board column on the left, side panel on the right, sized to fit the window. */
export function Stage({ top, bottom, board, children }: { top: ReactNode; bottom: ReactNode; board: ReactNode; children: ReactNode }) {
  return (
    <main className="flex min-w-0 flex-1 flex-col items-center justify-center gap-4 p-2 lg:flex-row lg:items-start lg:p-3">
      <div className="w-full" style={{ maxWidth: 'calc(100dvh - 6.5rem)' }}>
        {top}
        <div className="flex gap-2">{board}</div>
        {bottom}
      </div>
      <aside className="flex w-full max-w-xl shrink-0 flex-col rounded-lg lg:overflow-hidden bg-[#262522] lg:h-[calc(100dvh-1.5rem)] lg:w-[400px]">{children}</aside>
    </main>
  )
}

export const PanelTitle = ({ children }: { children: ReactNode }) => (
  <h2 className="flex items-center justify-center gap-2 bg-[#21201d] py-3 text-lg font-extrabold text-white">{children}</h2>
)

export function Bubble({ avatar, children }: { avatar: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-end gap-2">
      {avatar}
      <div className="relative min-h-16 flex-1 rounded-lg bg-white p-3 text-sm font-medium text-[#312e2b]">
        <span aria-hidden className="absolute -left-1.5 bottom-4 h-3 w-3 rotate-45 bg-white" />
        {children}
      </div>
    </div>
  )
}

const PIECES = [['p', 8, '♟'], ['n', 2, '♞'], ['b', 2, '♝'], ['r', 2, '♜'], ['q', 1, '♛']] as const

/** Name row above or below the board, with captured pieces and material lead. */
export function PlayerBar({ avatar, name, note, fen, color }: { avatar: ReactNode; name: string; note?: string; fen?: string; color?: 'w' | 'b' }) {
  let captured = ''
  let lead = 0
  if (fen && color) {
    const chess = new Chess(fen)
    const them = color === 'w' ? 'b' : 'w'
    for (const [type, start, glyph] of PIECES)
      captured += glyph.repeat(Math.max(0, start - chess.findPiece({ type, color: them }).length)) + ' '
    lead = material(chess, color) - material(chess, them)
  }
  return (
    <div className="flex h-12 items-center gap-2">
      <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded bg-[#3c3a37] text-2xl">{avatar}</span>
      <div className="leading-tight">
        <div className="text-sm font-bold text-white">
          {name} {note && <span className="font-normal text-[#989795]">({note})</span>}
        </div>
        <div className="text-xs tracking-tighter text-[#989795]">
          {captured.trim()} {lead > 0 && <span className="tracking-normal">+{lead}</span>}
        </div>
      </div>
    </div>
  )
}
