import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, readFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { seriesRequestFormat } from '../../vendor-knowledge/request.mjs'
import { readSourceFile, sha256, verifySource } from '../../vendor-knowledge/sources.mjs'
import { readJson } from '../series.mjs'
import { applySeriesResult } from './series-result.mjs'

/**
 * Shared series build pipeline.
 *
 * Stage vendor-maintained data, reconcile scoped results and bundle the query skill.
 */
export function buildSeries({ stage, bundle, sourcesRoot, module, moduleRoot, parseInputs }) {
  const sourceManifest = readJson(join(sourcesRoot, 'manifest.json'))
  assert.equal(sourceManifest.series, module.series,
    'source series mismatch: expected ' + module.series + ', got ' + sourceManifest.series)
  const registry = readJson(join(moduleRoot, 'sources.json'))
  assert.deepEqual([registry.series, registry.vendor], [module.series, module.vendor], '资料登记与系列不符')
  const seriesScope = parseInputs?.request.format === seriesRequestFormat
  const registeredSources = seriesScope ? parseInputs.request.sources : registry.sources
  assert.equal(Object.keys(sourceManifest.sources).length, registeredSources.length, '整理资料集合与系列登记不符')
  for (const source of registeredSources) {
    const entry = sourceManifest.sources[source.id]
    assert.deepEqual([entry?.kind, entry?.version, entry?.fingerprint],
      [source.kind, source.version, source.digest ?? 'sha256:' + source.sha256], `整理资料登记不符：${source.id}`)
    verifySource(sourcesRoot, { ...source, path: entry.original }, { retainFiles: false })
  }
  const { path, sha256: declared } = sourceManifest.retrieval
  assert.match(registry.retrievalSha256, /^[a-f0-9]{64}$/u, '系列缺少资料片段摘要')
  assert.equal(declared, registry.retrievalSha256, '资料片段清单摘要与登记不符')
  assert.equal(sha256(readSourceFile(sourcesRoot, path)), declared, '资料片段内容摘要与登记不符')

  const repoRoot = resolve(moduleRoot, '..', '..', '..', '..')
  const shared = join(repoRoot, 'tools', 'build', 'lib')
  const data = join(stage, 'data')
  cpSync(join(moduleRoot, 'data'), data, { recursive: true })
  if (seriesScope) applySeriesResult(data, module, JSON.parse(readFileSync(parseInputs.resultPath, 'utf8')))
  execFileSync(process.execPath, [join(shared, 'bundle-skill.cjs'), stage, sourcesRoot, basename(bundle), data, moduleRoot], { stdio: 'inherit' })
}
