import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  // Relative, so the build works from a subfolder such as GitHub Pages.
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    // The package's default entry imports Node's path/fs; this is its browser build.
    alias: { 'kokoro-js': fileURLToPath(new URL('./node_modules/kokoro-js/dist/kokoro.web.js', import.meta.url)) },
  },
  optimizeDeps: { exclude: ['kokoro-js', '@huggingface/transformers'] },
  worker: { format: 'es' },
})
