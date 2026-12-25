#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { resolve } from 'node:path'
import { loadSeriesContext, verifyHandoff, describeResult } from './handoff.mjs'
import { OUTPUT_ROOT } from './spec.mjs'

const usage = `用法: pnpm template:verify --series <domain/vendor/series> --sources-root <原厂资料根> [--root ${OUTPUT_ROOT}] [--allow-incomplete]

校验 <root>/<SERIES>/ 的 schema、清单逐文件 SHA-256、结构不变量与来源摘要复算。`

try {
  const { values } = parseArgs({
    options: {
      series: { type: 'string' },
      'sources-root': { type: 'string' },
      root: { type: 'string' },
      'allow-incomplete': { type: 'boolean' },
      help: { type: 'boolean' },
    },
    allowPositionals: false,
  })
  if (values.help) {
    console.log(usage)
    process.exit(0)
  }
  if (!values.series) throw new Error('--series is required (domain/vendor/series)')
  const sourcesRoot = values['sources-root'] ?? process.env.RAW_ROOT
  if (!sourcesRoot) throw new Error('--sources-root (or RAW_ROOT) is required')
  const ctx = loadSeriesContext(values.series, sourcesRoot)
  const manifest = verifyHandoff(ctx, resolve(values.root ?? OUTPUT_ROOT), { allowIncomplete: Boolean(values['allow-incomplete']) })
  console.log(JSON.stringify({
    format: manifest.format,
    series: manifest.series,
    complete: manifest.complete,
    files: Object.keys(manifest.files).length + 1,
    warnings: manifest.warnings.length,
  }, null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
