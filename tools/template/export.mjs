#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { resolve } from 'node:path'
import { loadSeriesContext, writeHandoff, describeResult } from './handoff.mjs'
import { OUTPUT_ROOT } from './spec.mjs'

const usage = `用法: pnpm template:export --series <domain/vendor/series> --sources-root <原厂资料根> [--out ${OUTPUT_ROOT}] [--allow-incomplete]

按 docs/template-handoff-spec.md 生成 puya-mcu-template-handoff/1 产物到 <out>/<SERIES>/。`

try {
  const { values } = parseArgs({
    options: {
      series: { type: 'string' },
      'sources-root': { type: 'string' },
      out: { type: 'string' },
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
  const result = writeHandoff(ctx, resolve(values.out ?? OUTPUT_ROOT), { allowIncomplete: Boolean(values['allow-incomplete']) })
  console.log(JSON.stringify(describeResult(ctx, result), null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
