#!/usr/bin/env node
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { loadSeries, readJson, seriesArgs } from '../build/series.mjs'
import sourceContents from '../build/lib/source-contents.cjs'
import { extractManualChunks } from './manual-chunks.mjs'
import { sha256, verifySource } from './sources.mjs'

function prepareSources() {
  const args = seriesArgs({ 'sources-root': { type: 'string' }, out: { type: 'string' } })
  assert.ok(args['sources-root'] && args.out, '需要 --sources-root 和 --out')
  const { module, moduleRoot } = loadSeries(args.series)
  const { series, vendor, distribution, sources: registry, retrievalSha256 } = readJson(join(moduleRoot, 'sources.json'))
  assert.deepEqual([series, vendor], [module.series, module.vendor], '资料登记与系列不符')
  const output = resolve(args.out)
  assert.ok(!existsSync(output), '整理资料目录已存在，请指定新目录：' + output)
  const root = resolve(args['sources-root'])
  const sourceKinds = { datasheet: 'ds', 'datasheet-summary': 'ds', reference: 'rm', sdk: 'sdk' }
  const sources = {}
  const chunks = []
  const provenance = {}
  for (const source of registry) {
    const { id, kind, version, path } = source
    assert.ok(!Object.hasOwn(sources, id), '重复来源 ID：' + id)
    const { digest: fingerprint, bytes } = verifySource(root, source, { retainFiles: false })
    const original = (kind === 'sdk' ? 'sdk/' : 'originals/') + basename(path)
    const hardwareSourceId = sourceKinds[kind] && `${vendor}:src.${sourceKinds[kind]}`
    sources[id] = { hardwareSourceId, kind, distribution, license: module.skill.license, version, fingerprint, original }
    if (kind === 'datasheet' || kind === 'reference') {
      const extracted = extractManualChunks({ source, series, bytes })
      assert.ok(extracted.chunks.length, '手册未生成资料片段：' + id)
      chunks.push(...extracted.chunks)
      provenance[id] = { sourceSha256: source.sha256, dependencies: extracted.dependencies, count: extracted.chunks.length }
    }
  }

  const contents = chunks.map(chunk => JSON.stringify(chunk)).join('\n') + '\n'
  const digest = sha256(contents)
  assert.equal(digest, retrievalSha256, '由原件提取的片段与登记摘要不符')

  mkdirSync(dirname(output), { recursive: true })
  const stage = mkdtempSync(join(dirname(output), '.prepared-'))
  try {
    for (const source of registry) {
      const { original } = sources[source.id]
      cpSync(join(root, source.path), join(stage, original), { recursive: true })
      verifySource(stage, { ...source, path: original }, { retainFiles: false })
    }
    writeFileSync(join(stage, 'chunks.jsonl'), contents)
    const profile = readJson(join(moduleRoot, 'data', 'project', 'profiles', `${series}.json`))
    const manifest = {
      series, distribution, sources, provenance,
      contents: sourceContents.buildSourceContents({ manifest: { sources }, sourcesRoot: stage, series, profile }),
      retrieval: { path: 'chunks.jsonl', sha256: digest, count: chunks.length }
    }
    writeFileSync(join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
    assert.ok(!existsSync(output), '整理资料目录已存在：' + output)
    renameSync(stage, output)
    console.log(`Prepared ${chunks.length} chunks and ${registry.length} sources in ${output}`)
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}

try {
  prepareSources()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
