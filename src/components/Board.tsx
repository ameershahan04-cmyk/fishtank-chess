import { Chess, type Square } from 'chess.js'
import { useState, type CSSProperties } from 'react'
import { Chessboard, type Arrow } from 'react-chessboard'
import type { ClassKey } from '../lib/review.ts'
import { ClassIcon } from './ui.tsx'

export const THEMES: Record<string, [string, string]> = {
  Green: ['#739552', '#ebecd0'],
  Brown: ['#b58863', '#f0d9b5'],
  Blue: ['#5d7ea8', '#dee3e6'],
  Purple: ['#7d5a9e', '#e8e0ef'],
}

export type Badge = { square: string; kind: ClassKey }

type Props = {
  fen: string
  orientation: 'white' | 'black'
  arrows?: Arrow[]
  squares?: Record<string, CSSProperties>
  badge?: Badge
  /** Whose pieces the user may move. Out of turn, moves are premoves. */
  movable?: 'w' | 'b'
  onMove?: (from: string, to: string) => void
  onCancel?: () => void
}

export function Board({ fen, orientation, arrows = [], squares = {}, badge, movable, onMove, onCancel }: Props) {
  const [picked, setPicked] = useState<{ fen: string; square: string } | null>(null)
  const selected = picked?.fen === fen ? picked.square : null
  const chess = new Chess(fen)
  const [dark, light] = THEMES[localStorage.getItem('board-theme') ?? ''] ?? THEMES.Green
  const mine = (sq: string) => !!movable && chess.get(sq as Square)?.color === movable
  const targets = selected && chess.turn() === movable ? chess.moves({ square: selected as Square, verbose: true }) : []

  const styles: Record<string, CSSProperties> = { ...squares }
  if (selected) styles[selected] = { ...styles[selected], background: 'rgba(255,255,0,0.45)' }
  for (const m of targets)
    styles[m.to] = {
      ...styles[m.to],
      backgroundImage: m.captured
        ? 'radial-gradient(circle, transparent 58%, rgba(0,0,0,0.3) 60%, rgba(0,0,0,0.3) 70%, transparent 72%)'
        : 'radial-gradient(circle, rgba(0,0,0,0.3) 18%, transparent 20%)',
    }

  const attempt = (from: string, to: string) => {
    setPicked(null)
    if (from !== to) onMove?.(from, to)
  }

  let badgePos: CSSProperties | undefined
  if (badge) {
    const file = badge.square.charCodeAt(0) - 97
    const rank = Number(badge.square[1]) - 1
    const x = orientation === 'white' ? file : 7 - file
    const y = orientation === 'white' ? 7 - rank : rank
    badgePos = { left: `${(x + 1) * 12.5}%`, top: `${y * 12.5}%` }
  }

  return (
    <div
      // Dragging a piece must not scroll the page on a phone.
      className="relative aspect-square w-full touch-none select-none"
      onContextMenu={(e) => (e.preventDefault(), onCancel?.())}
    >
      <Chessboard
        options={{
          position: fen,
          boardOrientation: orientation,
          arrows,
          squareStyles: styles,
          darkSquareStyle: { backgroundColor: dark },
          lightSquareStyle: { backgroundColor: light },
          canDragPiece: ({ square }) => !!square && mine(square),
          onPieceDrop: ({ sourceSquare, targetSquare }) => {
            if (targetSquare) attempt(sourceSquare, targetSquare)
            // The parent owns the position; the board redraws from `fen`.
            return false
          },
          onSquareClick: ({ square }) => {
            if (selected && !mine(square)) attempt(selected, square)
            else if (!selected && !chess.get(square as Square)) onCancel?.()
            else setPicked(mine(square) && square !== selected ? { fen, square } : null)
          },
        }}
      />
      {badge && (
        <div className="pointer-events-none absolute z-10 -translate-x-3/4 -translate-y-1/4 drop-shadow-lg" style={badgePos}>
          <ClassIcon k={badge.kind} size={30} />
        </div>
      )}
    </div>
  )
}

export function EvalBar({ cp, mate, orientation }: { cp: number; mate?: number; orientation: 'white' | 'black' }) {
  const white = 100 / (1 + Math.exp(-0.00368208 * cp))
  const label = mate ? `M${Math.abs(mate)}` : Math.abs(cp) >= 10000 ? '#' : (cp / 100).toFixed(1)
  return (
    <div
      role="meter"
      aria-label={`Evaluation ${label}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(white)}
      className={`relative flex w-6 shrink-0 overflow-hidden rounded bg-[#403e3c] ${orientation === 'white' ? 'flex-col-reverse' : 'flex-col'}`}
    >
      <div className="bg-[#f8f8f8] transition-all duration-500" style={{ height: `${white}%` }} />
      <span className="absolute inset-x-0 bottom-1 text-center text-[9px] font-bold text-stone-500 mix-blend-difference">{label}</span>
    </div>
  )
}
