import test from 'node:test'
import assert from 'node:assert/strict'
import { nextVendorVersion, parseVendorVersion, releaseTag } from '../lib/vendor-version.mjs'

test('parseVendorVersion accepts base and +N revisions', () => {
  assert.deepEqual(parseVendorVersion('0.1.42'), { base: '0.1.42', revision: 0 })
  assert.deepEqual(parseVendorVersion('0.1.42+2'), { base: '0.1.42', revision: 2 })
  assert.deepEqual(parseVendorVersion('0.1.42+10'), { base: '0.1.42', revision: 10 })
})

test('parseVendorVersion rejects invalid revisions', () => {
  for (const value of ['', 'v0.1.42', '0.1.42+0', '0.1.42+01', '0.1.42+2+3', '0.1.42+beta']) {
    assert.throws(() => parseVendorVersion(value), /版本号格式无效/u)
  }
})

test('releaseTag uses base version and numeric revision', () => {
  assert.equal(releaseTag('0.1.42'), 'assets-v0.1.42-r0')
  assert.equal(releaseTag('0.1.42+2'), 'assets-v0.1.42-r2')
  assert.equal(releaseTag('0.2.10'), 'assets-v0.2.10-r0')
})

test('nextVendorVersion keeps first release base and increments later revisions', () => {
  assert.equal(nextVendorVersion('0.1.42', []), '0.1.42')
  assert.equal(nextVendorVersion('0.1.42', ['0.1.42']), '0.1.42+1')
  assert.equal(nextVendorVersion('0.1.42', ['0.1.42', '0.1.42+2']), '0.1.42+3')
  assert.equal(nextVendorVersion('0.1.42+2', ['0.1.42+2']), '0.1.42+3')
  assert.equal(nextVendorVersion('0.1.42', ['0.1.41', '0.1.42+10']), '0.1.42+11')
})
