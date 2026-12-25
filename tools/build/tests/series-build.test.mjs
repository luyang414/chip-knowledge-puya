import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildSeries } from '../lib/series-pipeline.mjs'
import { verifySeriesParseRun } from '../../vendor-knowledge/registration.mjs'
import { sha256 } from '../../vendor-knowledge/sources.mjs'

function workspace(t) {
  const root = mkdtempSync(join(tmpdir(), 'knowledge-series-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

const writeJson = (file, value) => writeFileSync(file, JSON.stringify(value))

test('rejects another series before staging or invoking converters', t => {
  const root = workspace(t)
  const stage = join(root, 'stage')
  writeJson(join(root, 'manifest.json'), { series: 'PY32F072E' })
  assert.throws(() => buildSeries({ sourcesRoot: root, stage, module: { series: 'PY32F415' } }), /source series mismatch/)
  assert.ok(!existsSync(stage))
})

test('checks prepared retrieval bytes against the series lock before conversion', t => {
  const root = workspace(t)
  const configRoot = join(root, 'series')
  mkdirSync(configRoot)
  const stage = join(root, 'stage')
  const retrievalSha256 = sha256('registered chunks')
  const target = { series: 'MCU', vendor: 'puya' }
  writeJson(join(root, 'manifest.json'), { series: 'MCU', sources: {}, retrieval: { path: 'chunks.jsonl', sha256: retrievalSha256 } })
  writeJson(join(configRoot, 'sources.json'), { ...target, sources: [], retrievalSha256 })
  writeFileSync(join(root, 'chunks.jsonl'), 'modified chunks')
  assert.throws(() => buildSeries({ sourcesRoot: root, stage, module: target, moduleRoot: configRoot }), /资料片段内容摘要与登记不符/)
  assert.ok(!existsSync(stage))
})

test('a scoped build receipt binds the successful parse result and source digests', t => {
  const root = workspace(t)
  const requestDigest = sha256('request')
  const resultDigest = sha256('result')
  const sourceDigest = sha256('datasheet')
  const target = { domain: 'mcu', vendor: 'puya', series: 'MCU' }
  const request = { target, sources: [{ id: 'datasheet', sha256: sourceDigest }] }
  writeJson(join(root, 'parse-run.json'), {
    format: 'mcu-vendor-parse-run/1', status: 'parsed', target, requestDigest, resultDigest,
    sourceDigests: { datasheet: 'sha256:' + sourceDigest }
  })
  verifySeriesParseRun(root, request, requestDigest, resultDigest)
  assert.throws(() => verifySeriesParseRun(root, request, requestDigest, sha256('modified')), /系列解析回执结果摘要不符/)
})
