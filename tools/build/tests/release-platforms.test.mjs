import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createReleaseClient } from '../lib/release-platforms.mjs'

function fileWith(bytes) {
  const root = mkdtempSync(join(tmpdir(), 'release-platform-'))
  const file = join(root, 'asset.7z')
  writeFileSync(file, bytes)
  return { root, file }
}

function entry(bytes) {
  return { archive: { bytes, sha256: `sha256:${'a'.repeat(64)}` } }
}

test('GitHub client creates a release and uploads a missing asset', async () => {
  const { root, file } = fileWith('abc')
  const calls = []
  const fetcher = async (url, init) => {
    calls.push({ url: String(url), method: init?.method })
    if (String(url).includes('/releases/tags/')) return new Response(null, { status: 404 })
    if (String(url).endsWith('/releases')) {
      return Response.json({ upload_url: 'https://uploads.github.test/repos/owner/repo/releases/1/assets{?name,label}', assets: [] })
    }
    return Response.json({ browser_download_url: 'https://github.com/owner/repo/releases/download/assets-v0.1.42-r0/asset.7z', size: 3 })
  }
  try {
    const client = createReleaseClient('github', { repository: 'owner/repo', token: 't', fetcher, apiBase: 'https://api.github.test' })
    const url = await client.ensureArchive({ tag: 'assets-v0.1.42-r0', filename: 'asset.7z', file, entry: entry(3) })
    assert.equal(url, 'https://github.com/owner/repo/releases/download/assets-v0.1.42-r0/asset.7z')
    assert.ok(calls.some(call => call.method === 'POST' && call.url.endsWith('/releases')))
    assert.ok(calls.some(call => call.method === 'POST' && call.url.includes('uploads.github.test')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('Gitee client creates a release and uploads a missing attachment', async () => {
  const { root, file } = fileWith('abc')
  const calls = []
  const fetcher = async (url, init) => {
    calls.push({ url: String(url), method: init?.method })
    if (String(url).includes('/releases/tags/')) return new Response(null, { status: 404 })
    if (String(url).endsWith('/releases')) return Response.json({ id: 7, attach_files: [] })
    return Response.json({ browser_download_url: 'https://gitee.com/owner/repo/releases/download/assets-v0.1.42-r0/asset.7z' })
  }
  try {
    const client = createReleaseClient('gitee', { repository: 'owner/repo', token: 't', fetcher, apiBase: 'https://gitee.test/api/v5' })
    const url = await client.ensureArchive({ tag: 'assets-v0.1.42-r0', filename: 'asset.7z', file, entry: entry(3) })
    assert.equal(url, 'https://gitee.com/owner/repo/releases/download/assets-v0.1.42-r0/asset.7z')
    assert.ok(calls.some(call => call.method === 'POST' && call.url.includes('/releases/7/attach_files')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('GitHub rejects an existing asset whose SHA-256 differs', async () => {
  const { root, file } = fileWith('abc')
  let calls = 0
  const fetcher = async (url) => {
    calls += 1
    if (calls === 1) {
      return Response.json({ assets: [{ name: 'asset.7z', size: 3, browser_download_url: 'https://github.com/owner/repo/releases/download/assets-v0.1.42-r0/asset.7z' }] })
    }
    return new Response('bad', { status: 200 })
  }
  try {
    const client = createReleaseClient('github', { repository: 'owner/repo', token: 't', fetcher, apiBase: 'https://api.github.test' })
    await assert.rejects(() => client.ensureArchive({ tag: 'assets-v0.1.42-r0', filename: 'asset.7z', file, entry: entry(3) }), /SHA-256/u)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('GitHub retries 5xx responses', async () => {
  const { root, file } = fileWith('abc')
  let calls = 0
  const fetcher = async (url) => {
    calls += 1
    if (String(url).includes('/releases/tags/')) {
      return calls === 1 ? new Response(null, { status: 500 }) : new Response(null, { status: 404 })
    }
    if (String(url).endsWith('/releases')) {
      return Response.json({ upload_url: 'https://uploads.github.test/repos/owner/repo/releases/1/assets{?name,label}', assets: [] })
    }
    return Response.json({ browser_download_url: 'https://github.com/owner/repo/releases/download/assets-v0.1.42-r0/asset.7z', size: 3 })
  }
  try {
    const client = createReleaseClient('github', { repository: 'owner/repo', token: 't', fetcher, apiBase: 'https://api.github.test' })
    await assert.doesNotReject(() => client.ensureArchive({ tag: 'assets-v0.1.42-r0', filename: 'asset.7z', file, entry: entry(3) }))
    assert.ok(calls >= 4)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('unknown platform is rejected', () => {
  assert.throws(() => createReleaseClient('svn', { repository: 'owner/repo' }), /--platform/u)
})
