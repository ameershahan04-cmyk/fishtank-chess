// Only the single-threaded lite build: no COOP/COEP headers needed, and 2 MB instead of 95 MB.
import { cpSync, mkdirSync } from 'node:fs'
mkdirSync('public/stockfish', { recursive: true })
for (const ext of ['js', 'wasm'])
  cpSync(`node_modules/stockfish/bin/stockfish-19-lite-single.${ext}`, `public/stockfish/stockfish-19-lite-single.${ext}`)
cpSync('node_modules/stockfish/Copying.txt', 'public/stockfish/Copying.txt')
