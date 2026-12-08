import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const here = fileURLToPath(new URL('.', import.meta.url))
const buildScript = join(here, '..', 'build.mjs')
const fixturePack = join(here, 'fixtures', 'pack')
const fixtureSdk = join(here, 'fixtures', 'sdk', 'PY32F072E_Firmware_V1.1.2')

test('bundled project-generate entry runs plan', () => {
  const directory = mkdtempSync(join(tmpdir(), 'mcustudio-bundle-'))
  try {
    const bundle = join(directory, 'project-generate.mjs')
    execFileSync(process.execPath, [buildScript, bundle], { stdio: 'pipe' })
    const packRoot = join(directory, 'template')
    const dataRoot = join(directory, 'knowledge')
    mkdirSync(packRoot)
    for (const folder of ['core', 'ide']) cpSync(join(here, '..', folder), join(packRoot, folder), { recursive: true })
    cpSync(join(fixturePack, 'references', 'knowledge', 'project', 'profiles'), join(dataRoot, 'project', 'profiles'), { recursive: true })
    const projectRoot = join(directory, 'project')
    const request = join(directory, 'request.json')
    writeFileSync(request, JSON.stringify({
      contractVersion: 'project-generate/1',
      part: 'PY32F072C1BT7-E',
      series: 'PY32F072E',
      package: 'LQFP48',
      sdkRoot: fixtureSdk,
      sdkVersion: '1.1.2',
      library: 'HAL',
      toolchain: 'MDK-ARM',
      projectName: 'demo',
      projectRoot,
      driverCopy: 'need',
      stack: { minBytes: 512 },
      heap: { heapBytes: 256 },
    }), 'utf8')
    const output = execFileSync(process.execPath, [
      bundle, 'plan', '--request', request, '--pack', packRoot, '--data', dataRoot,
    ], { encoding: 'utf8' })
    const result = JSON.parse(output)
    assert.equal(result.status, 'ok')
    assert.equal(result.planHash.startsWith('sha256:'), true)
    assert.ok(result.files.some((file) => file.target === 'MDK-ARM/demo.uvprojx'))
    assert.equal(result.files.find(file => file.target === 'Core/SRC/rcc.c').source.base, 'template')
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
