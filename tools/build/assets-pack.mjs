#!/usr/bin/env node
/**
 * 打包当前厂商仓的全部系列，再生成一份带全部模板支持的 Studio 资源目录。
 * 用法：node tools/build/assets-pack.mjs [--series <domain/vendor/series>] [pack 参数...]
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '..', '..')
const vendorJson = JSON.parse(readFileSync(join(repoRoot, 'vendor.json'), 'utf8'))
const vendorRoot = join(repoRoot, 'knowledge', 'mcu', vendorJson.vendor)
const { values } = parseArgs({
  options: {
    series: { type: 'string' },
    'sources-root': { type: 'string' },
    'template-root': { type: 'string' },
    out: { type: 'string' },
    format: { type: 'string' },
    'skill-dir': { type: 'string' },
    'review-run': { type: 'string' },
    'review-confirmation': { type: 'string' },
  },
})
const series = values.series === undefined
  ? readdirSync(vendorRoot, { withFileTypes: true }).filter(entry => entry.isDirectory()
    && existsSync(join(vendorRoot, entry.name, 'module.json'))).map(entry => `mcu/${vendorJson.vendor}/${entry.name}`)
  : [values.series]
if (series.length === 0) throw new Error('没有可打包的系列')
const shouldBuild = values['sources-root'] !== undefined || values['template-root'] !== undefined
for (const item of series) {
  if (!shouldBuild) continue
  const buildArgs = [join(here, 'build.mjs'), '--series', item,
    ...(values['sources-root'] === undefined ? [] : ['--sources-root', values['sources-root']]),
    ...(values['template-root'] === undefined ? [] : ['--template-root', values['template-root']])]
  const result = spawnSync(process.execPath, buildArgs, { cwd: repoRoot, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
const extra = []
const input = process.argv.slice(2)
for (let index = 0; index < input.length; index += 1) {
  if (input[index] === '--series' || input[index] === '--sources-root' || input[index] === '--template-root') { index += 1; continue }
  extra.push(input[index])
}
const result = spawnSync(process.execPath, [join(here, 'pack-studio-assets.mjs'), '--series', series[0], ...extra], { cwd: repoRoot, stdio: 'inherit' })
process.exit(result.status ?? 1)
