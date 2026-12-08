#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { loadSeries, seriesArgs } from './series.mjs'

try {
  const { series } = seriesArgs()
  const { moduleRoot } = loadSeries(series)
  const tests = join(moduleRoot, 'tests')
  const files = readdirSync(tests, { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.test\.[cm]?js$/.test(entry.name))
    .map(entry => join(tests, entry.name)).sort()
  if (!files.length) throw new Error('no tests registered for ' + series)
  const run = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' })
  if (run.error) throw run.error
  process.exitCode = run.status ?? 1
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
