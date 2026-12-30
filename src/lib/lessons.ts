export type Step = {
  fen: string
  text: string
  /** UCI moves: the learner's accepted answers, then the reply, then the answers again. */
  line: string[][]
  /** The last answer must be checkmate (checked by `npm test`). */
  mate?: boolean
}
export type Lesson = {
  id: string
  level: 'Beginner' | 'Intermediate' | 'Advanced'
  title: string
  intro: string
  steps: Step[]
  /** Lichess puzzle theme for real-game practice after the steps. */
  theme?: string
}
export type Drill = { id: string; title: string; text: string; fen: string }

const one = (fen: string, text: string, ...answers: string[]): Step => ({ fen, text, line: [answers] })
const mate = (fen: string, text: string, move: string): Step => ({ fen, text, line: [[move]], mate: true })

export const LESSONS: Lesson[] = [
  {
    id: 'pieces', level: 'Beginner', title: 'How the pieces move',
    intro: 'Each piece moves its own way. Capture the black pawn each time.',
    steps: [
      one('4k3/8/8/8/R6p/8/8/4K3 w - - 0 1', 'Rooks move in straight lines: up, down and sideways.', 'a4h4'),
      one('4k3/8/7p/8/8/8/8/2B1K3 w - - 0 1', 'Bishops move diagonally, so each one stays on one colour.', 'c1h6'),
      one('4k3/7p/8/8/8/8/8/1Q2K3 w - - 0 1', 'The queen moves like a rook and a bishop together.', 'b1h7'),
      one('4k3/8/8/3p4/8/2N5/8/4K3 w - - 0 1', 'Knights move in an L shape and can jump over pieces.', 'c3d5'),
      one('4k3/8/8/8/8/3p4/4P3/4K3 w - - 0 1', 'Pawns walk straight forward but capture diagonally.', 'e2d3'),
    ],
  },
  {
    id: 'mate', level: 'Beginner', title: 'Checkmate', theme: 'mateIn1',
    intro: 'Checkmate means the king is attacked and cannot escape. That wins the game.',
    steps: [
      mate('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'The black king is stuck behind its own pawns. Mate on the back rank.', 'a1a8'),
      mate('6k1/8/6K1/8/8/8/8/1Q6 w - - 0 1', 'Your king guards the escape squares. Finish with the queen.', 'b1b8'),
    ],
  },
  {
    id: 'opening', level: 'Beginner', title: 'Opening principles',
    intro: 'In the opening: take the centre, bring out knights and bishops, then castle.',
    steps: [
      one('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'Put a pawn in the centre.', 'e2e4', 'd2d4'),
      one('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'Develop a knight towards the centre and attack the e5 pawn.', 'g1f3'),
      one('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'Develop your light-squared bishop to an active square.', 'f1c4', 'f1b5'),
      one('r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'Get your king safe: castle. Move the king two squares.', 'e1g1'),
    ],
  },
  {
    id: 'fork', level: 'Intermediate', title: 'Forks', theme: 'fork',
    intro: 'A fork attacks two things at once. Only one of them can run.',
    steps: [{ fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', text: 'Check the king and hit the rook with one knight move, then collect.', line: [['d5c7'], ['e8d7'], ['c7a8']] }],
  },
  {
    id: 'pin', level: 'Intermediate', title: 'Pins', theme: 'pin',
    intro: 'A pinned piece cannot move without exposing something more valuable behind it.',
    steps: [one('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'Pin the knight to the king.', 'f1b5')],
  },
  {
    id: 'skewer', level: 'Intermediate', title: 'Skewers', theme: 'skewer',
    intro: 'A skewer is a pin in reverse: the valuable piece is in front and has to move.',
    steps: [{ fen: '4q3/8/8/4k3/8/8/8/R5K1 w - - 0 1', text: 'Check the king so that the queen falls behind it.', line: [['a1e1'], ['e5d5'], ['e1e8']] }],
  },
  {
    id: 'discovered', level: 'Intermediate', title: 'Discovered attacks', theme: 'discoveredAttack',
    intro: 'Move one piece out of the way and the piece behind it strikes.',
    steps: [{ fen: '4q1k1/7p/8/8/4B3/8/8/4R1K1 w - - 0 1', text: 'Move the bishop with check. The rook is waiting behind it.', line: [['e4h7'], ['g8h7'], ['e1e8']] }],
  },
  {
    id: 'smothered', level: 'Advanced', title: 'Smothered mate', theme: 'smotheredMate',
    intro: 'A king boxed in by its own pieces can be mated by a single knight.',
    steps: [mate('6rk/6pp/7N/8/8/8/8/6K1 w - - 0 1', 'The black king has no air. Use the knight.', 'h6f7')],
  },
  { id: 'deflection', level: 'Advanced', title: 'Deflection', theme: 'deflection', intro: 'Force a defender away from the job it is doing.', steps: [] },
  { id: 'sacrifice', level: 'Advanced', title: 'Sacrifices', theme: 'sacrifice', intro: 'Give up material for something bigger.', steps: [] },
  { id: 'quiet', level: 'Advanced', title: 'Quiet moves', theme: 'quietMove', intro: 'The winning move is not always a check or a capture.', steps: [] },
]

export const DRILLS: Drill[] = [
  { id: 'rooks', title: 'Mate with two rooks', text: 'Take turns cutting off ranks until the king reaches the edge.', fen: '8/8/8/4k3/8/8/8/R3K2R w - - 0 1' },
  { id: 'queen', title: 'Mate with a queen', text: 'Box the king in with the queen, bring your king up, and do not stalemate.', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1' },
  { id: 'rook', title: 'Mate with a rook', text: 'Use your king opposite theirs, then check with the rook to push them back.', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1' },
]
