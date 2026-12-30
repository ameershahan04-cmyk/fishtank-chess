// `npm test` — real Stockfish, no browser: parser, helpers, every bot, and a game review.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { Chess } from 'chess.js'
import { botById, botMove, BOTS, newBotState } from '../src/bots/botsConfig.ts'
import { Engine, parseInfo, type Spawn } from '../src/hooks/useStockfishWorker.ts'
import { isSacrifice, tryMove, uciOf } from '../src/lib/chess.ts'
import { analyzeGame, estimateRating, parsePgn, spoken } from '../src/lib/review.ts'

assert.equal(parseInfo('info depth 9 multipv 2 score mate 3 pv e2e4 e7e5')!.line.score, 9970)
assert.equal(parseInfo('info depth 9 score mate -2 pv e2e4')!.line.score, -9980)
assert.equal(parseInfo('info depth 9 score cp 12 lowerbound pv e2e4'), null)
assert.equal(spoken('Nbxd7+'), 'Knight from b takes d7, check')
assert.equal(spoken('exd5'), 'e pawn takes d5')
assert.equal(spoken('e8=Q#'), 'e8, promotes to Queen, checkmate')
assert.equal(tryMove(new Chess(), 'e2e5'), null)
assert.ok(isSacrifice('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 'h5e5'))
assert.ok(!isSacrifice(new Chess().fen(), 'e2e4'))
assert.ok(estimateRating(95) > estimateRating(70))

const node: Spawn = (onLine, onError) => {
  const p = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js'])
  createInterface({ input: p.stdout }).on('line', onLine)
  p.on('exit', (code) => code && onError())
  return { post: (c) => p.stdin.write(c + '\n'), kill: () => p.kill() }
}
const engine = new Engine(node)

// Every bot plays a legal move as both colours, including a check position.
for (const bot of BOTS) {
  const game = new Chess()
  const states = { w: newBotState(), b: newBotState() }
  let last: { fen: string; uci: string } | null = null
  for (let ply = 0; ply < 6; ply++) {
    const fen = game.fen()
    const { uci } = await botMove(bot, { engine, fen, state: states[game.turn()], last, waitedMs: 3000 })
    assert.ok(tryMove(game, uci), `${bot.id} played illegal ${uci} in ${fen}`)
    last = { fen, uci }
  }
  console.log('ok', bot.id, game.history().join(' '))
}

const ctx = (fen: string) => ({ engine, fen, state: newBotState(), last: null, waitedMs: 0 })
const san = async (id: string, fen: string) => tryMove(new Chess(fen), (await botMove(botById(id), ctx(fen))).uci)!.san
const mateInOne = '6k1/5ppp/8/8/8/8/1P3PPP/R5K1 w - - 0 1'
assert.ok((await san('torturefish', mateInOne)).indexOf('#') < 0, 'TortureFish mated early')
assert.ok((await san('checkfish', mateInOne)).match(/[+#]/))

// Premovefish fires its queued move when legal.
const state = { ...newBotState(), premove: 'g1f3' }
assert.equal((await botMove(botById('premovefish'), { ...ctx(new Chess().fen()), state })).uci, 'g1f3')

// Fool's mate: the review must flag the losing move and credit the mate.
const second = new Engine(node)
const review = (await analyzeGame([engine, second], parsePgn('1. f3 e5 2. g4 Qh4#'), () => {}))!
assert.equal(review[2].key, 'blunder', `g4 was ${review[2].key}`)
assert.equal(review[3].evalAfter, -10000)
assert.equal(review[3].key, 'best')
assert.equal(uciOf({ from: review[3].from, to: review[3].to }), 'd8h4')
console.log(review.map((m) => `${m.san}: ${m.key} — ${m.text}`).join('\n'))
engine.kill()
second.kill()
const { username, findBrilliants } = await import('../src/lib/finder.ts')
assert.equal(username('https://www.chess.com/member/Hikaru/'), 'Hikaru')
assert.equal(username(' @DrNykterstein '), 'DrNykterstein')
assert.throws(() => username('a b?x=1'))
const opera = { url: 'x', date: 0, white: 'Morphy', black: 'Allies', pgn: '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#' }
const finderEngine = new Engine(node)
const found = await findBrilliants(finderEngine, opera, 'morphy')
assert.ok(found.some((h) => h.san === 'Qb8+'), `finder misses the queen sacrifice: ${found.map((h) => h.san)}`)
finderEngine.kill()
const { isSacrifice: offers } = await import('../src/lib/chess.ts')
// The d5 knight was already hanging, so a quiet king move offers nothing new.
assert.equal(offers('4k3/8/2p5/3N4/8/8/8/4K3 w - - 0 1', 'e1d2'), false)
// Moving a knight where a pawn takes it for nothing is an offer.
assert.equal(offers('4k3/8/2p5/8/8/2N5/8/4K3 w - - 0 1', 'c3d5'), true)
// A promotion is never a sacrifice.
assert.equal(offers('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7a8q'), false)
const { toPuzzle, answer, stormBonus } = await import('../src/lib/puzzles.ts')
const mate = toPuzzle({ game: { pgn: 'f3 e5 g4' }, puzzle: { id: 'x', rating: 500, solution: ['d8h4'] } })
assert.equal(mate.fen.split(' ')[1], 'b')
assert.deepEqual(mate.last, ['g2', 'g4'])
assert.equal(answer(mate.fen, 'd8h4', 'd8', 'h4'), 'd8h4')
assert.equal(answer(mate.fen, 'd8h4', 'b8', 'c6'), null)
// Any mate counts, even if it is not the listed one.
assert.equal(answer(mate.fen, 'b8c6', 'd8', 'h4'), 'd8h4')
assert.deepEqual([4, 5, 12, 20, 30, 35, 40].map(stormBonus), [0, 3, 5, 7, 10, 0, 10])
console.log('All checks passed.')
