#!/usr/bin/env node
// Builds src/main-process.ts into dist/<id>-main.cjs, which Voiden require()s
// in the Electron main process. The database drivers (pg, mysql2) are pure JS
// and get bundled in; SQLite uses Node's built-in node:sqlite, so there is no
// native module to ship per platform.
import { build } from 'esbuild'
import { existsSync, readFileSync } from 'fs'

const manifest = JSON.parse(readFileSync('./manifest.json', 'utf8'))
const pluginId = manifest.id
const entry = './src/main-process.ts'

if (!existsSync(entry)) {
  console.log('No main-process.ts found — skipping')
  process.exit(0)
}

await build({
  entryPoints: [entry],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: `dist/${pluginId}-main.cjs`,
  external: [
    'electron',
    'node:*',
    'child_process', 'fs', 'path', 'os', 'http', 'https', 'net', 'tls', 'dns', 'crypto',
    'worker_threads', 'stream', 'events', 'util', 'url', 'buffer', 'string_decoder', 'timers', 'zlib',
    '@voiden/sdk',
    // pg tries require('pg-native') only when asked for the native bindings
    'pg-native',
    // optional pg dependency for Cloudflare Workers
    'cloudflare:sockets',
  ],
  minify: true,
  logLevel: 'info',
})
console.log(`Built dist/${pluginId}-main.cjs`)
