#!/usr/bin/env node
import assert from 'node:assert/strict'
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { loadSeries } from '../build/series.mjs'
import { verifySource } from '../vendor-knowledge/sources.mjs'
import { HANDOFF_FORMAT, OUTPUT_ROOT } from './spec.mjs'

const usage = `用法: pnpm template:export --series <domain/vendor/series> --sources-root <原厂资料根> [--out ${OUTPUT_ROOT}] [--allow-incomplete]

阶段 1 骨架：校验命令行、系列登记和原厂资料来源摘要；结构化转换在阶段 2 实现。`

function checkInputs() {
  const parsed = parseArgs({
    options: {
      series: { type: 'string' },
      'sources-root': { type: 'string' },
      out: { type: 'string' },
      'allow-incomplete': { type: 'boolean' },
      help: { type: 'boolean' },
    },
    allowPositionals: false,
  })
  const values = parsed.values
  if (values.help) {
    console.log(usage)
    return null
  }
  assert.ok(values.series, '--series is required (domain/vendor/series)')
  const sourcesRoot = resolve(values['sources-root'] ?? process.env.RAW_ROOT ?? '')
  assert.ok(values['sources-root'] || process.env.RAW_ROOT, '--sources-root (or RAW_ROOT) is required')
  assert.ok(existsSync(sourcesRoot) && statSync(sourcesRoot).isDirectory(), '--sources-root is not a directory: ' + sourcesRoot)
  const root = realpathSync(sourcesRoot)
  const { module, moduleRoot } = loadSeries(values.series)
  const sources = JSON.parse(readFileSync(join(moduleRoot, 'sources.json'), 'utf8'))
  assert.deepEqual([sources.series, sources.vendor], [module.series, module.vendor], '资料登记与系列不符')
  for (const source of sources.sources) verifySource(root, source, { retainFiles: false })
  console.log(JSON.stringify({
    format: HANDOFF_FORMAT,
    series: values.series,
    sourcesRoot: root,
    sourcesVerified: sources.sources.length,
    out: resolve(values.out ?? OUTPUT_ROOT, module.subject),
    allowIncomplete: Boolean(values['allow-incomplete']),
  }, null, 2))
  throw new Error('template:export 结构化转换尚未实现（阶段 2）')
}

try {
  checkInputs()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
