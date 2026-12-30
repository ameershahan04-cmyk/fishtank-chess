export type Level = 'Beginner' | 'Intermediate' | 'Advanced'
export type Topic = 'Basics' | 'Tactics' | 'Checkmates' | 'Openings' | 'Gambits'
export type Step = {
  fen: string
  text: string
  /** UCI moves: the learner's accepted answers, then the reply, then the answers again. */
  line: string[][]
  /** What to say before the learner's second, third... move. */
  notes?: string[]
  /** The last answer must be checkmate (checked by `npm test`). */
  mate?: boolean
}
export type Lesson = {
  id: string
  level: Level
  topic: Topic
  title: string
  intro: string
  steps: Step[]
  /** Lichess puzzle theme for real-game practice after the steps. */
  theme?: string
}
export type Drill = { id: string; title: string; text: string; fen: string }

export const LEVELS: { level: Level; icon: string; blurb: string }[] = [
  { level: 'Beginner', icon: '♙', blurb: 'The rules, checkmate, and not losing pieces.' },
  { level: 'Intermediate', icon: '♘', blurb: 'Forks, pins, skewers and your first gambits.' },
  { level: 'Advanced', icon: '♕', blurb: 'Sacrifices, double checks and sharp gambits.' },
]

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const one = (fen: string, text: string, ...answers: string[]): Step => ({ fen, text, line: [answers] })
const mate = (fen: string, text: string, move: string): Step => ({ fen, text, line: [[move]], mate: true })
/** A forced sequence written as "mine reply mine ...". */
const seq = (fen: string, moves: string, text: string, ...notes: string[]): Step => ({ fen, text, line: moves.split(' ').map((m) => [m]), notes })

export const LESSONS: Lesson[] = [
  // ---------- Beginner ----------
  {
    id: 'pieces', level: 'Beginner', topic: 'Basics', title: 'How the pieces move',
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
    id: 'check', level: 'Beginner', topic: 'Basics', title: 'Getting out of check',
    intro: 'When your king is attacked you must move it, capture the attacker, or block.',
    steps: [
      one('4k3/8/8/8/8/8/8/r3K3 w - - 0 1', 'Move your king out of the line of fire.', 'e1d2', 'e1e2', 'e1f2'),
      one('4k3/8/8/8/8/8/8/R2rK3 w - - 0 1', 'Capture the piece that is giving check.', 'a1d1', 'e1d1'),
      one('4k3/8/8/8/8/8/2RPPP2/r3K3 w - - 0 1', 'Your king is stuck. Put something in the way.', 'c2c1'),
    ],
  },
  {
    id: 'hanging', level: 'Beginner', topic: 'Tactics', title: 'Free pieces', theme: 'hangingPiece',
    intro: 'A hanging piece has no defender. Spotting them wins most beginner games.',
    steps: [
      one('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', 'Something big is undefended. Take it.', 'd1d5'),
      one('4k3/8/5b2/8/8/2Q5/8/4K3 w - - 0 1', 'Look along the diagonals.', 'c3f6'),
    ],
  },
  {
    id: 'mate', level: 'Beginner', topic: 'Checkmates', title: 'Checkmate', theme: 'mateIn1',
    intro: 'Checkmate means the king is attacked and cannot escape. That wins the game.',
    steps: [
      mate('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'The black king is stuck behind its own pawns. Mate on the back rank.', 'a1a8'),
      mate('6k1/8/6K1/8/8/8/8/1Q6 w - - 0 1', 'Your king guards the escape squares. Finish with the queen.', 'b1b8'),
    ],
  },
  {
    id: 'opening', level: 'Beginner', topic: 'Openings', title: 'Opening principles',
    intro: 'In the opening: take the centre, bring out knights and bishops, then castle.',
    steps: [
      one(START, 'Put a pawn in the centre.', 'e2e4', 'd2d4'),
      one('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'Develop a knight towards the centre and attack the e5 pawn.', 'g1f3'),
      one('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', 'Develop your light-squared bishop to an active square.', 'f1c4', 'f1b5'),
      one('r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'Get your king safe: castle. Move the king two squares.', 'e1g1'),
    ],
  },
  {
    id: 'pawnfork', level: 'Beginner', topic: 'Tactics', title: 'Your first fork', theme: 'fork',
    intro: 'A fork attacks two pieces at once, and even a humble pawn can do it.',
    steps: [one('4k3/8/8/2n1b3/8/8/3P4/3QK3 w - - 0 1', 'Push a pawn so it attacks both black pieces.', 'd2d4')],
  },
  // ---------- Intermediate ----------
  {
    id: 'fork', level: 'Intermediate', topic: 'Tactics', title: 'Knight and queen forks', theme: 'fork',
    intro: 'Check the king and hit something else in the same move. The king must run first.',
    steps: [
      seq('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7 e8d7 c7a8', 'Fork the king and rook with your knight.', 'Now collect the rook.'),
      seq('r5k1/8/8/8/8/8/8/3QK3 w - - 0 1', 'd1d5 g8g7 d5a8', 'Find a queen check that also attacks the rook.', 'Take it.'),
    ],
  },
  {
    id: 'pin', level: 'Intermediate', topic: 'Tactics', title: 'Pins', theme: 'pin',
    intro: 'A pinned piece cannot move without exposing something more valuable behind it.',
    steps: [
      one('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'Pin the knight to the king.', 'f1b5'),
      one('4k3/8/2n5/1B6/3P4/8/8/4K3 w - - 0 1', 'The knight is pinned, so it cannot run. Attack it with something cheap.', 'd4d5'),
    ],
  },
  {
    id: 'skewer', level: 'Intermediate', topic: 'Tactics', title: 'Skewers', theme: 'skewer',
    intro: 'A skewer is a pin in reverse: the valuable piece is in front and has to move.',
    steps: [
      seq('4q3/8/8/4k3/8/8/8/R5K1 w - - 0 1', 'a1e1 e5d5 e1e8', 'Check the king so that the queen falls behind it.', 'Take the queen.'),
      seq('7q/8/5k2/8/8/8/8/2B1K3 w - - 0 1', 'c1b2 f6g6 b2h8', 'Now do it with the bishop.', 'Take the queen.'),
    ],
  },
  {
    id: 'discovered', level: 'Intermediate', topic: 'Tactics', title: 'Discovered attacks', theme: 'discoveredAttack',
    intro: 'Move one piece out of the way and the piece behind it strikes.',
    steps: [seq('4q1k1/7p/8/8/4B3/8/8/4R1K1 w - - 0 1', 'e4h7 g8h7 e1e8', 'Move the bishop with check. The rook is waiting behind it.', 'The queen is all yours.')],
  },
  {
    id: 'backrank', level: 'Intermediate', topic: 'Checkmates', title: 'Back-rank mates', theme: 'backRankMate',
    intro: 'Pawns that shelter a king can also trap it. Use your heavy pieces together.',
    steps: [{ ...seq('r5k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1', 'e2e8 a8e8 e1e8', 'Black has one defender. You have two rooks.', 'Recapture for mate.'), mate: true }],
  },
  {
    id: 'queensgambit', level: 'Intermediate', topic: 'Gambits', title: "Queen's Gambit trap",
    intro: "The Queen's Gambit offers a wing pawn to win the centre. If Black clings to it, you punish them.",
    steps: [seq(START, 'd2d4 d7d5 c2c4 d5c4 e2e3 b7b5 a2a4 c7c6 a4b5 c6b5 d1f3', 'Start with the queen pawn.',
      'Now offer the c-pawn.', 'Open a path for your bishop to win the pawn back.', 'Black is defending it. Hit the pawn chain.', 'Capture.', 'The long diagonal is open. Find the move that wins material.')],
  },
  {
    id: 'evans', level: 'Intermediate', topic: 'Gambits', title: 'Evans Gambit',
    intro: 'Give a pawn on b4 to gain time, then build a giant centre.',
    steps: [seq(START, 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b2b4 c5b4 c2c3 b4a5 d2d4', 'Open with the king pawn.',
      'Develop and attack e5.', 'Aim the bishop at f7.', 'The gambit: offer the b-pawn to the bishop.', 'Kick the bishop and prepare d4.', 'Take the centre.')],
  },
  {
    id: 'kingsgambit', level: 'Intermediate', topic: 'Gambits', title: "King's Gambit",
    intro: 'The most romantic opening: give the f-pawn to open lines towards Black\u2019s king.',
    steps: [seq(START, 'e2e4 e7e5 f2f4 e5f4 g1f3 d7d5 e4d5 g8f6 f1c4', 'Open with the king pawn.',
      'The gambit: offer the f-pawn.', 'Develop and stop the queen check.', 'Black strikes back. Capture.', 'Develop your bishop and guard d5.')],
  },
  // ---------- Advanced ----------
  {
    id: 'decoyfork', level: 'Advanced', topic: 'Tactics', title: 'Sacrifice into a fork', theme: 'attraction',
    intro: 'If the fork is not there yet, give something up to drag the king onto the right square.',
    steps: [seq('6k1/5pp1/3q4/6N1/8/8/8/6KR w - - 0 1', 'h1h8 g8h8 g5f7 h8g8 f7d6', 'Offer the rook with check. The king has to take it.', 'Now the fork is on.', 'Collect the queen.')],
  },
  {
    id: 'doublecheck', level: 'Advanced', topic: 'Checkmates', title: 'Double check', theme: 'doubleCheck',
    intro: 'Two pieces give check at once, so the king must move. This is R\u00e9ti against Tartakower, 1910.',
    steps: [{ ...seq('rnb1kb1r/pp3ppp/2p5/4q3/4n3/3Q4/PPPB1PPP/2KR1BNR w kq - 0 1', 'd3d8 e8d8 d2g5 d8c7 g5d8', 'Start with a queen sacrifice.', 'Move the bishop so two pieces give check.', 'Finish it.'), mate: true }],
  },
  {
    id: 'smothered', level: 'Advanced', topic: 'Checkmates', title: "Philidor's smothered mate", theme: 'smotheredMate',
    intro: 'A king boxed in by its own pieces can be mated by a single knight.',
    steps: [{ ...seq('5rk1/5Npp/8/8/2Q5/8/8/6K1 w - - 0 1', 'f7h6 g8h8 c4g8 f8g8 h6f7', 'Move the knight to give double check.', 'Now sacrifice the queen.', 'Smother the king.'), mate: true }],
  },
  {
    id: 'greekgift', level: 'Advanced', topic: 'Tactics', title: 'The Greek gift', theme: 'sacrifice',
    intro: 'A bishop sacrifice on h7 that drags the king into the open.',
    steps: [seq('rnbq1rk1/pppn1ppp/4p3/3pP3/3P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 1', 'd3h7 g8h7 f3g5 h7g8 d1h5', 'Give the bishop away with check.', 'Bring the knight in with check.', 'Now the queen joins. Threaten mate.')],
  },
  {
    id: 'friedliver', level: 'Advanced', topic: 'Gambits', title: 'Fried Liver Attack',
    intro: 'A knight sacrifice on f7 that pulls the black king to the centre.',
    steps: [seq(START, 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d5 e4d5 f6d5 g5f7 e8f7 d1f3', 'Open with the king pawn.',
      'Develop and attack e5.', 'Aim at f7.', 'Attack f7 a second time.', 'Capture.', 'Sacrifice the knight.', 'Check the king and attack d5 again.')],
  },
  {
    id: 'danish', level: 'Advanced', topic: 'Gambits', title: 'Danish Gambit',
    intro: 'Two pawns for two raking bishops. Only for the brave.',
    steps: [seq(START, 'e2e4 e7e5 d2d4 e5d4 c2c3 d4c3 f1c4 c3b2 c1b2', 'Open with the king pawn.',
      'Challenge the centre.', 'Offer a pawn.', 'Ignore it and develop.', 'Take back, with both bishops aimed at the king.')],
  },
  { id: 'deflection', level: 'Advanced', topic: 'Tactics', title: 'Deflection', theme: 'deflection', intro: 'Force a defender away from the job it is doing.', steps: [] },
  { id: 'defender', level: 'Advanced', topic: 'Tactics', title: 'Remove the defender', theme: 'capturingDefender', intro: 'Capture the piece that is holding everything together.', steps: [] },
  { id: 'quiet', level: 'Advanced', topic: 'Tactics', title: 'Quiet moves', theme: 'quietMove', intro: 'The winning move is not always a check or a capture.', steps: [] },
]

export const DRILLS: Drill[] = [
  { id: 'rooks', title: 'Mate with two rooks', text: 'Take turns cutting off ranks until the king reaches the edge.', fen: '8/8/8/4k3/8/8/8/R3K2R w - - 0 1' },
  { id: 'queen', title: 'Mate with a queen', text: 'Box the king in with the queen, bring your king up, and do not stalemate.', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1' },
  { id: 'rook', title: 'Mate with a rook', text: 'Use your king opposite theirs, then check with the rook to push them back.', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1' },
]
