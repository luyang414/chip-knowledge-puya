import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'

const repoRoot = new URL('../../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/u, '$1')
const script = join(repoRoot, 'tools/build/publish-release.mjs')
const abcSha = `sha256:${'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'}`

function entry(version, archiveName, fingerprint) {
  return {
    assetId: 'puya.py32f072e', skillId: 'kb-mcu-puya-py32f072e', packageId: 'puya.py32f072e',
    kind: 'knowledge', version, title: 'Test', vendor: 'puya', distribution: 'distributable',
    contentFingerprint: fingerprint, target: { kind: 'mcu-series', vendor: 'puya', series: 'PY32F072E', parts: [] },
    contents: {}, tags: [], archive: { url: `knowledge/${archiveName}`, archiveFormat: '7z', sha256: abcSha, bytes: 3 },
  }
}

function writeCatalog(root, entries) {
  const directory = join(root, 'knowledge')
  mkdirSync(directory, { recursive: true })
  for (const item of entries) writeFileSync(join(root, item.archive.url), 'abc')
  writeFileSync(join(root, 'vendor-catalog.json'), JSON.stringify({
    format: 'mcustudio-vendor-catalog/1',
    vendor: { id: 'puya', name: '普冉' },
    generatedAt: '2026-12-09T00:00:00.000Z',
    entries,
  }, null, 2))
}

test('publish-release dry-run creates and accumulates a catalog', () => {
  const root = mkdtempSync(join(tmpdir(), 'vendor-publish-'))
  try {
    writeCatalog(root, [entry('0.1.42', 'a.7z', `sha256:${'a'.repeat(64)}`)])
    const first = spawnSync(process.execPath, [script, '--dry-run', '--allow-new',
      '--release-base-url', 'https://fixture.test/releases', '--artifacts', root,
      '--previous', join(root, 'vendor-catalog.published.json')], { encoding: 'utf8' })
    assert.equal(first.status, 0, first.stderr)
    const published = JSON.parse(readFileSync(join(root, 'vendor-catalog.published.json'), 'utf8'))
    assert.equal(published.entries.length, 1)
    assert.match(published.entries[0].archive.url, /assets-v0\.1\.42-r0/u)

    writeCatalog(root, [
      entry('0.1.42', 'a.7z', `sha256:${'a'.repeat(64)}`),
      entry('0.1.42+1', 'b.7z', `sha256:${'b'.repeat(64)}`),
    ])
    const second = spawnSync(process.execPath, [script, '--dry-run',
      '--release-base-url', 'https://fixture.test/releases', '--artifacts', root,
      '--previous', join(root, 'vendor-catalog.published.json')], { encoding: 'utf8' })
    assert.equal(second.status, 0, second.stderr)
    const accumulated = JSON.parse(readFileSync(join(root, 'vendor-catalog.published.json'), 'utf8'))
    assert.deepEqual(accumulated.entries.map(item => item.version), ['0.1.42', '0.1.42+1'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('publish-release refuses a new catalog without --allow-new', () => {
  const root = mkdtempSync(join(tmpdir(), 'vendor-publish-'))
  try {
    writeCatalog(root, [entry('0.1.42', 'a.7z', `sha256:${'a'.repeat(64)}`)])
    const result = spawnSync(process.execPath, [script, '--dry-run',
      '--release-base-url', 'https://fixture.test/releases', '--artifacts', root,
      '--previous', join(root, 'missing.json')], { encoding: 'utf8' })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /--allow-new/u)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
