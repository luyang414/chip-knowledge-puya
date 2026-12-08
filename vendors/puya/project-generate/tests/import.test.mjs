import assert from 'node:assert/strict'
import { mkdtempSync, existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { importConfig } from '../engine/import.mjs'

const CONFIGURATOR = {
  name: 'PY32F072C1BT7-E',
  platform: 'MDK-ARM',
  vendor: 'Puya',
  series: 'PY32F072E',
  chip: 'PY32F072C1BT7-E',
  firmversion: '1.1.2',
  frameWork: 'cortex-m0+',
  minstack: '0x200',
  minheap: '0x100',
  ramSize: '0x4000',
  flashSize: '0x20000',
  library_copy: 'need',
  appVersion: '0.1',
  templateVersion: 1,
  createTime: 1795484407181,
}

function temporaryProject() {
  return mkdtempSync(join(tmpdir(), 'mcustudio-engine-import-'))
}

function hasCode(code) {
  return (error) => error?.code === code
}

test('import builds a descriptor without writing by default', () => {
  const root = temporaryProject()
  try {
    writeFileSync(join(root, 'app.mcustudio'), JSON.stringify(CONFIGURATOR), 'utf8')
    const result = importConfig({
      request: { projectRoot: root, package: 'LQFP48', library: 'HAL' },
    })
    assert.equal(result.status, 'ok')
    assert.equal(result.wrote, false)
    assert.equal(result.projectDescriptor.hardware.part, 'PY32F072C1BT7-E')
    assert.equal(result.projectDescriptor.project.library, 'HAL')
    assert.deepEqual(readdirSync(root), ['app.mcustudio'])
    assert.equal(existsSync(join(root, 'mcustudio.json')), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('import reports a missing configurator', () => {
  const root = temporaryProject()
  try {
    assert.throws(
      () => importConfig({ request: { projectRoot: root, package: 'LQFP48', library: 'HAL' } }),
      hasCode('no_configurator'),
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
