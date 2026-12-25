import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, repoRoot } from '../build/series.mjs'
import { createParseRequest, createSeriesParseRequest } from './request.mjs'
import { coverageSignatureName, verifyMaintainerSignature } from './review-signature.mjs'
import { readSourceFile, sha256 } from './sources.mjs'

export function registeredRequest(module, moduleRoot, part, packageName, taskId) {
  assert.ok(typeof taskId === 'string' && /^[a-z0-9-]+$/.test(taskId)
    && module.production?.tasks?.includes(taskId), taskId + ' 未登记为系列制作任务')
  const vendor = readJson(join(repoRoot, 'vendor.json'))
  const task = readJson(join(moduleRoot, 'tasks', taskId + '.json'))
  assert.equal(task.id, taskId, '任务文件与已登记的 ID 不符')
  const request = createParseRequest({
    vendor, module, sourceRegistry: readJson(join(moduleRoot, 'sources.json')), part, packageName, task
  })
  return { vendor, request }
}

export function registeredSeriesRequest(module, moduleRoot, confirmationBytes) {
  const vendor = readJson(join(repoRoot, 'vendor.json'))
  const baselineBytes = readSourceFile(moduleRoot, 'coverage-baseline.json')
  const planBytes = readSourceFile(moduleRoot, 'coverage-plan.json')
  const sourceRegistry = readJson(join(moduleRoot, 'sources.json'))
  const bytes = confirmationBytes ?? Buffer.from(JSON.stringify({
    format: 'mcu-vendor-coverage-confirmation/1', target: JSON.parse(baselineBytes).target,
    coverageBaselineDigest: sha256(baselineBytes),
    sourceDigests: Object.fromEntries(sourceRegistry.sources.filter(source => module.inputs.sourceIds.includes(source.id))
      .map(({ id, digest, sha256 }) => [id, digest ?? 'sha256:' + sha256])),
    verdict: 'preview'
  }, null, 2) + '\n')
  const request = createSeriesParseRequest({
    vendor, module, sourceRegistry, baselineBytes, planBytes, confirmationBytes: bytes,
    preview: JSON.parse(bytes).verdict === 'preview'
  })
  return { vendor, request, baselineBytes, planBytes, confirmationBytes: bytes }
}

export function readCoverageConfirmation(run, requireSignature = false) {
  const bytes = readSourceFile(run, 'coverage-confirmation.json')
  const { verdict } = JSON.parse(bytes)
  if (verdict === 'confirmed' || requireSignature || existsSync(join(run, coverageSignatureName))) {
    assert.equal(verdict, 'confirmed', '正式归档需要维护者覆盖基准确认记录')
    verifyMaintainerSignature(bytes, readSourceFile(run, coverageSignatureName))
  }
  return bytes
}

export function verifySeriesParseRun(run, request, requestDigest, resultDigest) {
  const receipt = JSON.parse(readSourceFile(run, 'parse-run.json'))
  assert.equal(receipt.format, 'mcu-vendor-parse-run/1', '系列解析回执格式不符')
  assert.equal(receipt.status, 'parsed', '系列解析尚未成功')
  assert.deepEqual(receipt.target, request.target, '系列解析回执目标不符')
  assert.equal(receipt.requestDigest, requestDigest, '系列解析回执请求摘要不符')
  assert.equal(receipt.resultDigest, resultDigest, '系列解析回执结果摘要不符')
  assert.deepEqual(receipt.sourceDigests, Object.fromEntries(request.sources.map(source => [source.id, source.digest ?? 'sha256:' + source.sha256])),
    '系列解析回执资料摘要不符')
}
