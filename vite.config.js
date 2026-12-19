import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: { fs: { deny: ['.env', '.env.*', '.dev.vars*', '*.{crt,pem}', '**/.git/**', '**/.wrangler/**', '**/data/**', '**/*.sqlite*'] } },
})
