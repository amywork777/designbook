import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // openscad-wasm ships its ~13MB wasm inlined as base64 — no asset path, but a big chunk.
  build: { chunkSizeWarningLimit: 20000 },
  // All tests are pure (adapters) or node-based (vendored engine tests) — no DOM needed.
  test: { environment: 'node' },
})
