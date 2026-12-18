/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { defineConfig } from 'vite'

// Phone testing: HTTPS=1 serves a self-signed HTTPS dev server on the LAN, because camera,
// location and liveness need a secure context. Off by default (plain localhost is secure already).
const https = process.env.HTTPS === '1'

export default defineConfig({
  plugins: [react(), tailwindcss(), ...(https ? [basicSsl()] : [])],
  server: https ? { host: true } : {},
  test: {
    // Frontend component tests opt into jsdom with `// @vitest-environment jsdom`.
    environment: 'node',
    include: [
      'src/**/*.test.{ts,tsx}',
      'shared/**/*.test.ts',
      'amplify/**/*.test.ts',
      'scripts/**/*.test.ts',
      'tests/unit/**/*.test.ts',
    ],
    passWithNoTests: true,
  },
})
