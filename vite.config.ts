import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  plugins: [react(), tailwind()],
  build: {
    license: { fileName: 'THIRD_PARTY_LICENSES.txt' },
    rolldownOptions: {
      output: {
        postBanner: '/* Dependency license notices: ../THIRD_PARTY_LICENSES.txt */',
      },
    },
  },
  test: { include: ['tests/**/*.test.ts'] },
})
