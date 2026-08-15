import * as esbuild from 'esbuild'
import { gzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'

const watch = process.argv.includes('--watch')
const outfile = 'dist/notifyre-widget.js'

const options = {
  entryPoints: ['src/index.ts'],
  bundle: true,
  minify: true,
  sourcemap: true,
  outfile,
  format: 'iife',
  globalName: 'NotifyreWidget',
  target: ['es2020'],
}

if (watch) {
  const ctx = await esbuild.context(options)
  await ctx.watch()
  console.log('watching for changes...')
} else {
  await esbuild.build(options)
  const raw = readFileSync(outfile)
  const gzipped = gzipSync(raw)
  console.log(
    `built ${outfile} — ${(raw.length / 1024).toFixed(1)}KB raw, ${(gzipped.length / 1024).toFixed(1)}KB gzipped`,
  )
}
