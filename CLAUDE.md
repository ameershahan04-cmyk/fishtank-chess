# FishTank Chess

Local web app: play or watch gimmick Stockfish bots, then review games with a spoken coach.

`npm run dev` · `npm test` (real Stockfish in Node, no browser) · `npx tsc -b` · `npm run build`

## Layout
- `src/hooks/useStockfishWorker.ts` — all UCI communication (`Engine`, parser).
- `src/hooks/useKokoroVoice.ts` + `src/workers/kokoroWorker.ts` — TTS, off the UI thread.
- `src/bots/botsConfig.ts` — every bot. Site bots follow iwantcheckmate.com's shipped code, not title guesses.
- `src/lib/review.ts` — classification, accuracy, coach text. `src/lib/chess.ts` — exchange/sacrifice helpers.

## Rules
- **MultiPV:** set `setoption name MultiPV value N` before every search. Default 10. Bots that rank every move use N = legal move count. Game Review uses 2 (best + second) and probes use 1, for speed.
- Game Review searches positions in parallel on a pool of single-threaded workers (`useStockfishPool`).
- Parse `score cp` and `score mate`. Mate becomes `10000 - mate*10` (`mate > 0`) or `-10000 - mate*10`, so math never sees NaN.
- Engine scores are from the side to move; convert to White's view only for display.
- **chess.js v1:** `move()` throws on illegal input. Use `tryMove()` or `try/catch`.
- **react-chessboard v5:** props go in one `options` object (`onPieceDrop`, `arrows`, `squareStyles`, `boardOrientation`).
- **Sound:** synthesize with Web Audio (`src/lib/sound.ts`); no audio files.
- **Stockfish:** `postinstall` copies the lite single-thread build to `public/stockfish/`; load it by URL, never import it.
- **Kokoro:** `vite.config.ts` aliases `kokoro-js` to its web build and excludes it from dependency pre-bundling.
- Bots may mutate their `BotState`; the caller passes a copy and keeps it only if the move is played.
- Imports of local TS files keep the `.ts`/`.tsx` extension so `npm test` runs under plain Node.
- **Lichess:** no engine UI may be reachable while a Lichess game is live (`live` in `App.tsx`). Board API seeks are Rapid or slower.
- Tricky moves and Trickyfish share `findTrap` (`src/lib/trap.ts`); Game Review and the Brilliant Finder share `grade` (`src/lib/review.ts`).
- Site: https://ameershahan04-cmyk.github.io/fishtank-chess/ serves the `gh-pages` branch, which holds the contents of `dist/`. Pushing `main` does not redeploy.
