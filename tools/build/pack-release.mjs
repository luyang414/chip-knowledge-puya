#!/usr/bin/env node
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { verifyProductionReview } from './lib/production-review.mjs'
import { ARCHIVE_FORMATS, DEFAULT_ARCHIVE_FORMAT, writeStudioArchive } from './lib/studio-archive.mjs'
import { loadSeries, seriesArgs } from './series.mjs'

function packRelease() {
  const args = seriesArgs({
    scope: { type: 'string' }, 'skill-dir': { type: 'string' }, 'review-run': { type: 'string' },
    'review-confirmation': { type: 'string' }, 'review-signature': { type: 'string' },
    out: { type: 'string' }, format: { type: 'string', default: DEFAULT_ARCHIVE_FORMAT }, preview: { type: 'boolean' }
  })
  assert.ok(['series', 'peripheral'].includes(args.scope), '需要 --scope series 或 --scope peripheral')
  assert.ok(args['skill-dir'] && args['review-run'] && args.out, '需要 --skill-dir、--review-run 和 --out')
  assert.ok(ARCHIVE_FORMATS.has(args.format), '--format 仅支持 7z 和 zip')
  const { module, moduleRoot } = loadSeries(args.series, args.scope)
  assert.ok(module.production, '当前系列范围缺少仓内复核登记')

  const output = resolve(args.out)
  assert.ok(!existsSync(output), '归档目录已存在：' + output)
  mkdirSync(dirname(output), { recursive: true })
  const stage = mkdtempSync(join(dirname(output), '.knowledge-release-'))
  try {
    // Verify the same snapshot used to produce the archive.
    const snapshot = join(stage, 'candidate')
    const release = join(stage, 'release')
    cpSync(resolve(args['skill-dir']), snapshot, { recursive: true })
    const review = verifyProductionReview({
      series: args.series, module, moduleRoot, scope: args.scope, skillDir: snapshot, runDir: args['review-run'],
      confirmation: args['review-confirmation'], signature: args['review-signature'], preview: args.preview,
    })
    const { skillId, version, contentFingerprint } = review.payload.candidate
    const name = `${skillId}-${version}.${args.format}`
    mkdirSync(release)
    const { path, ...archive } = writeStudioArchive(args.format, join(release, name), snapshot)
    const receipt = {
      format: 'mcu-vendor-release/1', scope: args.scope, skillId, version, contentFingerprint,
      distribution: module.skill.distribution, reviewDigest: review.reviewDigest,
      reviewStatus: args.preview ? 'preview' : 'confirmed', archive: { ...archive, path: name }
    }
    writeFileSync(join(release, 'release-receipt.json'), JSON.stringify(receipt, null, 2) + '\n')
    assert.ok(!existsSync(output), '归档目录已存在：' + output)
    renameSync(release, output)
    console.log(JSON.stringify({ output, ...receipt }, null, 2))
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}

try {
  packRelease()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
