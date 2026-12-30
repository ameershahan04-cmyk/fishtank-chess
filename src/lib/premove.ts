import { Chess, type Square } from 'chess.js'

export type Premove = { from: string; to: string }

/** Could this piece ever go there? Blocking and checks are judged when the premove is played. */
export function reachable(chess: Chess, { from, to }: Premove) {
  const piece = chess.get(from as Square)
  if (!piece || from === to || chess.get(to as Square)?.type === 'k') return false
  const dx = Math.abs(to.charCodeAt(0) - from.charCodeAt(0))
  const step = Number(to[1]) - Number(from[1])
  const dy = Math.abs(step)
  const forward = piece.color === 'w' ? 1 : -1
  if (piece.type === 'n') return dx * dy === 2
  if (piece.type === 'b') return dx === dy
  if (piece.type === 'r') return !dx || !dy
  if (piece.type === 'q') return dx === dy || !dx || !dy
  if (piece.type === 'k') return (dx <= 1 && dy <= 1) || (from[0] === 'e' && dx === 2 && !dy)
  if (step === forward) return dx <= 1
  return !dx && step === 2 * forward && from[1] === (piece.color === 'w' ? '2' : '7')
}

/** The position as it will look if every premove goes through. */
export function premoved(fen: string, queue: Premove[], promotion = 'q') {
  const chess = new Chess(fen)
  for (const { from, to } of queue) {
    const piece = chess.get(from as Square)
    if (!piece) continue
    const castles = piece.type === 'k' && Math.abs(to.charCodeAt(0) - from.charCodeAt(0)) === 2
    chess.remove(from as Square)
    chess.remove(to as Square)
    const promotes = piece.type === 'p' && (to[1] === '8' || to[1] === '1')
    chess.put({ type: promotes ? (promotion as 'q') : piece.type, color: piece.color }, to as Square)
    if (castles) {
      const short = to[0] === 'g'
      const rook = chess.remove(((short ? 'h' : 'a') + to[1]) as Square)
      if (rook) chess.put(rook, ((short ? 'f' : 'd') + to[1]) as Square)
    }
  }
  return chess.fen()
}
