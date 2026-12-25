import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { seriesRequestFormat } from '../../vendor-knowledge/request.mjs'
import { readCoverageConfirmation } from '../../vendor-knowledge/registration.mjs'
import { verifyMaintainerSignature } from '../../vendor-knowledge/review-signature.mjs'
import { reviewRun, verifyConfirmation } from '../../vendor-knowledge/review.mjs'
import { readSourceFile } from '../../vendor-knowledge/sources.mjs'
import { buildTools, loadSeries } from '../series.mjs'

export function verifyProductionReview({ series, module, moduleRoot, skillDir, runDir, confirmation, scope, preview, signature }) {
  if (!module.production) return
  assert.ok(runDir, series + ' 打包需要 --review-run')
  const run = resolve(runDir)
  const request = JSON.parse(readSourceFile(run, 'parse-request.json'))
  const seriesScope = request.format === seriesRequestFormat
  assert.equal(seriesScope, scope === 'series', '系列候选须使用厂商仓的系列复核流程（--scope series）')
  assert.equal(Boolean(request.task?.basePackage), scope === 'peripheral', '专项候选须使用 --scope peripheral')
  const registration = scope ? loadSeries(series, scope) : { module, moduleRoot }
  if (scope && preview) {
    assert.equal(registration.module.skill.distribution, 'local_only', '预览归档仅可用于 local_only 候选')
  }
  if (seriesScope) {
    if (preview) {
      assert.equal(request.preview, true, '预览归档需要显式准备的预览批次')
      assert.ok(!confirmation && !signature, '系列预览归档无需候选确认和签名')
    } else {
      assert.notEqual(request.preview, true, '预览批次无法正式归档')
      readCoverageConfirmation(run, true)
    }
  }
  const review = reviewRun(run, skillDir, registration)
  assert.ok(review.payload.candidate && review.payload.issues.length === 0,
    '复核批次有待处理项：' + review.payload.issues.join('；'))
  if (!seriesScope || !preview) {
    assert.ok(confirmation, series + ' 打包需要 --review-confirmation')
    const approval = readFileSync(confirmation)
    verifyConfirmation(review, JSON.parse(approval))
    if (scope && !preview) {
      assert.ok(signature, '正式打包需要 --review-signature')
      verifyMaintainerSignature(approval, readFileSync(signature))
    }
  }
  // Verify files outside the displayed scope before including them in the archive.
  execFileSync(process.execPath, [join(buildTools, 'verify.mjs'), '--series', series, '--skill-dir', skillDir, ...(scope ? ['--scope', scope] : [])], { stdio: ['ignore', 'pipe', 'inherit'] })
  return review
}
