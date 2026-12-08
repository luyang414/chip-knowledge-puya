import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { plan } from '../engine/plan.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const fixturePack = join(here, '..')
const fixtureData = join(here, 'fixtures', 'pack', 'references', 'knowledge')
const fixtureSdk = join(here, 'fixtures', 'sdk', 'PY32F072E_Firmware_V1.1.2')

function temporaryDirectory(prefix = 'mcustudio-plan-') {
  return mkdtempSync(join(tmpdir(), prefix))
}

function request(projectRoot, overrides = {}) {
  return {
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
    ...overrides,
  }
}

function hasCode(code) {
  return (error) => error?.code === code
}

test('plan builds the MDK/HAL plan and does not write', () => {
  const projectRoot = temporaryDirectory()
  try {
    const result = plan({ request: request(projectRoot), packRoot: fixturePack, dataRoot: fixtureData })
    assert.equal(result.status, 'ok')
    assert.equal(result.command, 'plan')
    assert.match(result.planHash, /^sha256:[a-f0-9]{64}$/)
    assert.equal(result.sdk.version, '1.1.2')
    assert.equal(result.target.device, 'PY32F072ExB')
    assert.deepEqual(result.target.memory, { flashBytes: 131072, ramBytes: 16384 })
    assert.equal(result.files.length, 32)
    assert.ok(result.files.some((file) => file.target === 'Core/SRC/main.c'))
    assert.ok(result.files.some((file) => file.generator === 'mdk-scatter'))
    assert.equal(result.buildCommand.steps[0].executable, 'UV4')
    assert.equal(result.projectDescriptor.project.origin, 'skeleton')
    assert.deepEqual(readdirSync(projectRoot), [])
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})

test('plan hash covers source bytes and includes IDE companion files', () => {
  const projectRoot = temporaryDirectory()
  const sdkParent = temporaryDirectory('mcustudio-sdk-')
  const sdkRoot = join(sdkParent, 'PY32F072E_Firmware_V1.1.2')
  try {
    cpSync(fixtureSdk, sdkRoot, { recursive: true })
    const first = plan({ request: request(projectRoot, { sdkRoot }), packRoot: fixturePack, dataRoot: fixtureData })
    const source = join(sdkRoot, 'Drivers', 'PY32F072E_HAL_Driver', 'Src', 'py32f072e_hal.c')
    writeFileSync(source, `${readFileSync(source, 'utf8')}\n/* changed */\n`)
    const second = plan({ request: request(projectRoot, { sdkRoot }), packRoot: fixturePack, dataRoot: fixtureData })
    assert.notEqual(first.planHash, second.planHash)
    assert.ok(Array.isArray(first.inputs) && first.inputs.some((input) => input.target === 'Core/SRC/main.c'))

    const cmake = plan({ request: request(projectRoot, { toolchain: 'CMake' }), packRoot: fixturePack, dataRoot: fixtureData })
    assert.ok(cmake.files.some((file) => file.target === 'cmake/arm-none-eabi.cmake'))
    assert.deepEqual(cmake.buildCommand.steps[0].args, ['--preset', 'default'])
    assert.deepEqual(cmake.buildCommand.steps[1].args, ['--build', '--preset', 'default'])
    const eide = plan({ request: request(projectRoot, { toolchain: 'EIDE' }), packRoot: fixturePack, dataRoot: fixtureData })
    assert.ok(eide.files.some((file) => file.target === 'EIDE/Makefile'))
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
    rmSync(sdkParent, { recursive: true, force: true })
  }
})

test('plan rejects a non-empty project root', () => {
  const projectRoot = temporaryDirectory()
  try {
    writeFileSync(join(projectRoot, 'keep.txt'), 'user file')
    assert.throws(
      () => plan({ request: request(projectRoot), packRoot: fixturePack, dataRoot: fixtureData }),
      hasCode('not_empty'),
    )
    assert.deepEqual(readdirSync(projectRoot), ['keep.txt'])
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})

test('plan detects SDK version from the SDK root, not only the request', () => {
  const projectRoot = temporaryDirectory()
  try {
    assert.throws(
      () => plan({ request: request(projectRoot, { sdkVersion: '9.9.9' }), packRoot: fixturePack, dataRoot: fixtureData }),
      hasCode('sdk_mismatch'),
    )
    const sdkWithoutVersion = temporaryDirectory('mcustudio-sdk-')
    try {
      cpSync(fixtureSdk, sdkWithoutVersion, { recursive: true })
      assert.throws(
        () => plan({ request: request(projectRoot, { sdkRoot: sdkWithoutVersion }), packRoot: fixturePack, dataRoot: fixtureData }),
        hasCode('sdk_mismatch'),
      )
    } finally {
      rmSync(sdkWithoutVersion, { recursive: true, force: true })
    }
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})

test('plan rejects a package mismatch and a relative project root', () => {
  const projectRoot = temporaryDirectory()
  try {
    assert.throws(
      () => plan({ request: request(projectRoot, { package: 'QFN32' }), packRoot: fixturePack, dataRoot: fixtureData }),
      hasCode('package_mismatch'),
    )
    assert.throws(
      () => plan({ request: request('relative-project'), packRoot: fixturePack, dataRoot: fixtureData }),
      hasCode('invalid_input'),
    )
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})

test('plan fails when a template is missing from the pack', () => {
  const projectRoot = temporaryDirectory()
  const pack = temporaryDirectory('mcustudio-pack-')
  try {
    cpSync(join(fixturePack, 'core'), join(pack, 'core'), { recursive: true })
    rmSync(join(pack, 'core', 'common', 'main.h'))
    assert.throws(
      () => plan({ request: request(projectRoot), packRoot: pack, dataRoot: fixtureData }),
      hasCode('missing_template'),
    )
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
    rmSync(pack, { recursive: true, force: true })
  }
})

test('plan fails when a referenced SDK file is missing', () => {
  const projectRoot = temporaryDirectory()
  const sdk = temporaryDirectory('mcustudio-sdk-')
  try {
    cpSync(fixtureSdk, sdk, { recursive: true })
    rmSync(join(sdk, 'Drivers', 'PY32F072E_HAL_Driver', 'Src', 'py32f072e_hal.c'))
    assert.throws(
      () => plan({ request: request(projectRoot, { sdkRoot: sdk }), packRoot: fixturePack, dataRoot: fixtureData }),
      hasCode('sdk_mismatch'),
    )
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
    rmSync(sdk, { recursive: true, force: true })
  }
})

test('plan selects LL/EIDE for another package', () => {
  const projectRoot = temporaryDirectory()
  try {
    const result = plan({
      request: request(projectRoot, {
        part: 'PY32F072K3BU7-E',
        package: 'QFN32',
        library: 'LL',
        toolchain: 'EIDE',
        projectName: 'demo-ll',
      }),
      packRoot: fixturePack, dataRoot: fixtureData,
    })
    assert.equal(result.status, 'ok')
    assert.equal(result.target.package, 'QFN32')
    assert.equal(result.ide.id, 'EIDE')
    assert.equal(result.ide.referenceBase, 'EIDE')
    assert.equal(result.files.find((file) => file.target === 'Core/SRC/main.c').source.path, 'core/common/main.c')
    assert.ok(!result.files.some((file) => file.target.endsWith('hal_msp.c')))
    assert.ok(result.files.some((file) => file.target === 'Drivers/PY32F072E_HAL_Driver/Src/py32f072e_ll_utils.c'))
    assert.equal(result.buildCommand.steps[0].cwd, 'EIDE')
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})
