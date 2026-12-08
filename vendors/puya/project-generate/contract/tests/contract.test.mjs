import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import {
  ContractError,
  PLACEHOLDERS,
  buildGenerationModel,
  validateProfile,
} from '../model.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const profilePath = join(here, '..', 'examples', 'PY32F072E.profile.json')
const templateRoot = join(here, '..', '..', 'core')
const profile = JSON.parse(readFileSync(profilePath, 'utf8'))

function build(overrides = {}) {
  return buildGenerationModel({
    profile,
    profilePath: 'project/profiles/PY32F072E.json',
    request: {
      part: 'PY32F072C1BT7-E',
      series: 'PY32F072E',
      package: 'LQFP48',
      library: 'HAL',
      toolchain: 'MDK-ARM',
      projectName: 'demo',
      driverCopy: 'need',
      stack: { minBytes: 512 },
      heap: { heapBytes: 256 },
      ...overrides,
    },
  })
}

test('validates the profile contract and rejects unsafe paths', () => {
  const parsed = validateProfile(profile)
  assert.equal(parsed.series, 'PY32F072E')
  assert.deepEqual(Object.keys(parsed.parts), [
    'PY32F072C1BT7-E', 'PY32F072C1BU7-E', 'PY32F072K3BU7-E', 'PY32F072R1BT7-E',
  ])
  const unsafe = structuredClone(profile)
  unsafe.sdk.system = 'C:\\SDK\\system.c'
  assert.throws(() => validateProfile(unsafe), error => error instanceof ContractError && error.field === 'sdk.system')
  const missing = structuredClone(profile)
  delete missing.parts['PY32F072C1BT7-E'].startup['MDK-ARM']
  assert.throws(() => validateProfile(missing), /invalid startup\/linker toolchain set/)
})

test('builds the PY32F072C1BT7-E / LQFP48 / HAL / MDK model', () => {
  const model = build()
  assert.equal(model.modelFormat, 'mcu-generation-model/1')
  assert.deepEqual(model.target, {
    part: 'PY32F072C1BT7-E',
    package: 'LQFP48',
    pinCount: 48,
    device: 'PY32F072ExB',
    define: 'PY32F072ExB',
    memory: { flashBytes: 131072, ramBytes: 16384 },
    stack: { minBytes: 512 },
    heap: { heapBytes: 256 },
  })
  assert.deepEqual(model.defines, ['USE_HAL_DRIVER', 'PY32F072ExB'])
  assert.deepEqual(model.includes, [
    '../Core/INC',
    '../Drivers/CMSIS/Include',
    '../Drivers/CMSIS/Device/PY32F072E/Include',
    '../Drivers/PY32F072E_HAL_Driver/Inc',
  ])
  assert.equal(model.ide.id, 'MDK-ARM')
  assert.equal(model.ide.referenceBase, 'MDK-ARM')
  assert.equal(model.ide.projectFile, 'MDK-ARM/demo.uvprojx')
  assert.deepEqual(model.groups, [
    { name: 'Application/MDK-ARM', files: ['startup_py32f072exx.s'] },
    {
      name: 'Application/User/Core',
      files: ['../Core/SRC/main.c', '../Core/SRC/rcc.c', '../Core/SRC/gpio.c', '../Core/SRC/py32f072e_it.c', '../Core/SRC/py32f072e_hal_msp.c'],
    },
    { name: 'Drivers/CMSIS', files: ['../Core/SRC/system_py32f072e.c'] },
    {
      name: 'Drivers/PY32F072E_HAL_Driver',
      files: ['hal', 'hal_rcc', 'hal_rcc_ex', 'hal_cortex', 'hal_dma', 'hal_flash', 'hal_gpio', 'hal_pwr', 'hal_exti']
        .map(name => `../Drivers/PY32F072E_HAL_Driver/Src/py32f072e_${name}.c`),
    },
  ])
  const byTarget = new Map(model.files.map(file => [file.target, file]))
  assert.equal(byTarget.get('Core/SRC/main.c').source.path, 'core/common/main.c')
  assert.equal(byTarget.get('Core/INC/py32f072e_it.h').source.path, 'core/variants/f072e/it.h')
  assert.equal(byTarget.get('Core/SRC/system_py32f072e.c').source.path, 'Templates/PY32F072Exx_Templates/Src/system_py32f072e.c')
  assert.equal(byTarget.get('MDK-ARM/startup_py32f072exx.s').source.path, 'Templates/PY32F072Exx_Templates/MDK-ARM/startup_py32f072exx.s')
  assert.deepEqual(byTarget.get('MDK-ARM/startup_py32f072exx.s').patch, { stackSize: 512, heapSize: 256 })
  assert.equal(byTarget.get('MDK-ARM/demo.sct').generator, 'mdk-scatter')
  assert.equal(byTarget.get('MDK-ARM/demo.uvprojx').generator, 'ide:MDK-ARM')
  for (const entry of model.files) {
    assert.ok(entry.source === undefined ? entry.generator !== undefined : entry.source.path.length > 0)
    assert.ok(!entry.target.startsWith('/') && !/^[A-Za-z]:/.test(entry.target))
  }
  assert.deepEqual(model.ide.buildCommand.steps, [
    { executable: 'UV4', args: ['-b', 'demo.uvprojx', '-o', 'build.log'], cwd: 'MDK-ARM', shell: false },
  ])
  assert.equal(model.projectDescriptor.hardware.part, 'PY32F072C1BT7-E')
  assert.equal(model.projectDescriptor.project.origin, 'skeleton')
  assert.equal(model.projectDescriptor.project.generator.profile, 'PY32F072E')
})

test('selects LL and EIDE for another package without reusing HAL files', () => {
  const model = build({
    part: 'PY32F072K3BU7-E',
    series: 'PY32F072E',
    package: 'QFN32',
    library: 'LL',
    toolchain: 'EIDE',
    projectName: 'demo-ll',
  })
  assert.equal(model.target.package, 'QFN32')
  assert.equal(model.target.pinCount, 32)
  assert.deepEqual(model.defines, ['USE_FULL_LL_DRIVER', 'PY32F072ExB'])
  assert.deepEqual(model.includes, [
    '../Core/INC',
    '../Drivers/CMSIS/Include',
    '../Drivers/CMSIS/Device/PY32F072E/Include',
    '../Drivers/PY32F072E_HAL_Driver/Inc',
  ])
  const targets = model.files.map(file => file.target)
  assert.ok(targets.includes('Core/SRC/main.c'))
  assert.ok(!targets.includes('Core/SRC/py32f072e_hal_msp.c'))
  assert.ok(!targets.includes('Core/INC/py32f072e_hal_conf.h'))
  assert.equal(model.files.find(file => file.target === 'Core/SRC/main.c').source.path, 'core/common/main.c')
  assert.ok(targets.includes('Drivers/PY32F072E_HAL_Driver/Src/py32f072e_ll_utils.c'))
  assert.ok(!targets.includes('Drivers/PY32F072E_HAL_Driver/Src/py32f072e_hal.c'))
  assert.ok(targets.includes('EIDE/startup_py32f072exx.s'))
  assert.ok(targets.includes('EIDE/py32f072exb.ld'))
  assert.equal(model.ide.referenceBase, 'EIDE')
  assert.equal(model.ide.projectFile, 'EIDE/demo-ll.code-workspace')
  assert.deepEqual(model.ide.buildCommand.steps, [
    { executable: 'make', args: [], cwd: 'EIDE', shell: false },
  ])
  assert.deepEqual(model.groups.find(group => group.name === 'Application'), {
    name: 'Application',
    files: ['../Core/SRC/main.c', '../Core/SRC/rcc.c', '../Core/SRC/gpio.c', '../Core/SRC/py32f072e_it.c'],
  })
})

test('rejects package mismatch, unsupported library, and unknown part', () => {
  assert.throws(
    () => build({ package: 'QFN32' }),
    error => error instanceof ContractError && error.code === 'package_mismatch',
  )
  assert.throws(
    () => build({ library: 'STD' }),
    error => error instanceof ContractError && error.code === 'unsupported',
  )
  assert.throws(
    () => build({ part: 'PY32F072C1BT6-E' }),
    error => error instanceof ContractError && error.code === 'not_covered',
  )
})

test('driverCopy all adds one explicit Driver tree entry', () => {
  const model = build({ driverCopy: 'all' })
  const tree = model.files.find(file => file.role === 'driver-tree')
  assert.deepEqual(tree, {
    target: 'Drivers',
    role: 'driver-tree',
    kind: 'tree',
    source: { base: 'sdk', path: 'Drivers' },
    includeInProject: false,
  })
  assert.ok(model.warnings.some(warning => warning.includes('whole Drivers tree')))
})

test('committed MDK/HAL model fixture matches the builder', () => {
  const fixture = JSON.parse(readFileSync(
    join(here, '..', 'examples', 'PY32F072C1BT7-E.LQFP48.HAL.MDK.model.json'),
    'utf8',
  ))
  assert.deepEqual(fixture, build())
})

test('factory templates use declared placeholders and preserve the generated layout', () => {
  for (const name of readdirSync(templateRoot, { recursive: true, withFileTypes: true })) {
    if (!name.isFile()) continue
    const source = readFileSync(join(name.parentPath, name.name), 'utf8')
    assert.doesNotMatch(source, /USER CODE/)
    for (const match of source.matchAll(/\{\{([^}]+)\}\}/g)) {
      assert.ok(PLACEHOLDERS.includes(match[1]), match[0])
    }
  }
})
