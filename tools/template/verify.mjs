#!/usr/bin/env node
import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { HANDOFF_FORMAT, OUTPUT_ROOT } from './spec.mjs'

const usage = `用法: pnpm template:verify --series <domain/vendor/series> --sources-root <原厂资料根> --root <交接产物根> [--allow-incomplete]

阶段 1 骨架：校验命令行和产物目录存在；schema、逐文件摘要、结构不变量与来源复算在阶段 2/3 实现。`

function main() {
  const parsed = parseArgs({
    options: {
      series: { type: 'string' },
      'sources-root': { type: 'string' },
      root: { type: 'string' },
      'allow-incomplete': { type: 'boolean' },
      help: { type: 'boolean' },
    },
    allowPositionals: false,
  })
  const values = parsed.values
  if (values.help) {
    console.log(usage)
    return
  }
  assert.ok(values.series, '--series is required (domain/vendor/series)')
  assert.ok(values['sources-root'] || process.env.RAW_ROOT, '--sources-root (or RAW_ROOT) is required')
  const sourcesRoot = resolve(values['sources-root'] ?? process.env.RAW_ROOT ?? '')
  assert.ok(existsSync(sourcesRoot) && statSync(sourcesRoot).isDirectory(), '--sources-root is not a directory: ' + sourcesRoot)
  const root = resolve(values.root ?? OUTPUT_ROOT)
  assert.ok(existsSync(root) && statSync(root).isDirectory(), '--root is not a directory: ' + root)
  console.log(JSON.stringify({
    format: HANDOFF_FORMAT,
    series: values.series,
    root,
    sourcesRoot,
    allowIncomplete: Boolean(values['allow-incomplete']),
  }, null, 2))
  throw new Error('template:verify 校验尚未实现（阶段 2/3）')
}

try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
