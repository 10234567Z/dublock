import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  optimizeDeps: { include: ['mediabunny', '@mediabunny/aac-encoder', '@mediapipe/tasks-vision'] },
  build: {
    target: 'es2023',
    rolldownOptions: { input: ['index.html', 'demo/index.html'] },
    // The optional AAC encoder carries a WASM binary. It loads on export only.
    chunkSizeWarningLimit: 1150,
  },
})
