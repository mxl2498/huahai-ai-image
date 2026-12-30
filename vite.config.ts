import { defineConfig } from 'vite'
import { realpathSync } from 'node:fs'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Keep HTML and asset paths on the same drive through Windows junctions.
  root: realpathSync.native(__dirname),
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1500,
  },
})
