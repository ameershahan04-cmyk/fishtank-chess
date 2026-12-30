import { Chess } from 'chess.js'
import { useEffect, useState, type CSSProperties } from 'react'
import { premoved, reachable, type Premove } from '../lib/premove.ts'
import { play } from '../lib/sound.ts'

const RED: CSSProperties = { background: 'rgba(235,97,80,0.8)' }

/**
 * Chess.com-style premove queue: play as many as you like while waiting. One fires each turn,
 * and the first illegal one cancels the rest. `execute` returns false if the move is illegal.
 */
export function usePremoves(fen: string, myTurn: boolean, execute: (from: string, to: string) => boolean, promotion = 'q') {
  const [queue, setQueue] = useState<Premove[]>([])
  useEffect(() => {
    if (!myTurn || !queue.length) return
    const [next, ...rest] = queue
    setQueue(execute(next.from, next.to) ? rest : [])
    // Fires when the position changes, not when a premove is added.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, myTurn])
  const shown = queue.length ? premoved(fen, queue, promotion) : fen
  return {
    shown,
    queue,
    squares: Object.fromEntries(queue.flatMap(({ from, to }) => [[from, RED], [to, RED]])) as Record<string, CSSProperties>,
    add(from: string, to: string) {
      if (!reachable(new Chess(shown), { from, to })) return
      setQueue((q) => [...q, { from, to }])
      play('premove')
    },
    clear: () => setQueue([]),
  }
}
