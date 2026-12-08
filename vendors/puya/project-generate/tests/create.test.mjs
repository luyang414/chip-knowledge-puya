import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { create } from '../engine/create.mjs'
import { plan } from '../engine/plan.mjs'
import { scan } from '../engine/scan.mjs'
import { verify } from '../engine/verify.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const fixturePack = join(here, '..')
const fixtureData = join(here, 'fixtures', 'pack', 'references', 'knowledge')
const fixtureSdk = join(here, 'fixtures', 'sdk', 'PY32F072E_Firmware_V1.1.2')

function temporaryDirectory(prefix = 'mcustudio-create-') {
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

test('create writes the MDK skeleton and renders templates', () => {
  const projectRoot = temporaryDirectory()
  try {
    const result = create({ request: request(projectRoot), packRoot: fixturePack, dataRoot: fixtureData })
    assert.equal(result.status, 'ok')
    assert.equal(result.command, 'create')
    const main = readFileSync(join(projectRoot, 'Core', 'SRC', 'main.c'), 'utf8')
    assert.doesNotMatch(main, /\{\{/)
    assert.match(main, /Studio_RCC_Init\(\);/)
    assert.doesNotMatch(main, /USER CODE/)
    const header = readFileSync(join(projectRoot, 'Core', 'INC', 'main.h'), 'utf8')
    assert.doesNotMatch(header, /\{\{/)
    const startup = readFileSync(join(projectRoot, 'MDK-ARM', 'startup_py32f072exx.s'), 'utf8')
    assert.match(startup, /Stack_Size\s+EQU\s+0x00000200/)
    assert.match(startup, /Heap_Size\s+EQU\s+0x00000100/)
    const scatter = readFileSync(join(projectRoot, 'MDK-ARM', 'demo.sct'), 'utf8')
    assert.match(scatter, /LR_IROM1 0x08000000 0x00020000/)
    const uvprojx = readFileSync(join(projectRoot, 'MDK-ARM', 'demo.uvprojx'), 'utf8')
    assert.match(uvprojx, /<Device>PY32F072ExB<\/Device>/)
    assert.match(uvprojx, /<Define>USE_HAL_DRIVER,PY32F072ExB<\/Define>/)
    assert.match(uvprojx, /<TargetName>demo<\/TargetName>/)
    assert.match(uvprojx, /<GroupName>Application\/MDK-ARM<\/GroupName>/)
    assert.match(uvprojx, /<GroupName>Application\/User\/Core<\/GroupName>/)
    assert.match(uvprojx, /<OutputDirectory>\.\\demo\\<\/OutputDirectory>/)
    assert.match(uvprojx, /<CreateHexFile>1<\/CreateHexFile>/)
    const inputs = Array.from(uvprojx.matchAll(/<FileName>([^<]+)<\/FileName>\s*<FileType>(\d+)<\/FileType>\s*<FilePath>([^<]+)<\/FilePath>/g))
    assert.ok(inputs.some(([, , , path]) => path === '..\\Core\\SRC\\main.c'))
    assert.ok(inputs.some(([, name]) => /\.s$/i.test(name)))
    for (const [, name, type] of inputs) assert.equal(type, /\.s$/i.test(name) ? '2' : '1', name)
    assert.deepEqual(readdirSync(join(projectRoot, 'Core')).sort(), ['INC', 'SRC'])
    const uvoptx = readFileSync(join(projectRoot, 'MDK-ARM', 'demo.uvoptx'), 'utf8')
    assert.match(uvoptx, /<pMon>BIN\\CMSIS_AGDI\.dll<\/pMon>/)
    assert.match(uvoptx, /<nTsel>3<\/nTsel>/)
    assert.match(uvoptx, /<Key>CMSIS_AGDI<\/Key>\s*<Name>[^<]*-FS08000000 -FL020000 -FP0\(\$\$Device:PY32F072ExB\$CMSIS\\Flash\\PY063xx_128\.FLM\)/)
    assert.ok(existsSync(join(projectRoot, 'Drivers', 'PY32F072E_HAL_Driver', 'Src', 'py32f072e_hal.c')))
    assert.match(readFileSync(join(projectRoot, '.gitignore'), 'utf8'), /^\/build\/$/m)
    assert.doesNotMatch(uvprojx, /\.gitignore/)
    assert.deepEqual(readdirSync(projectRoot).sort(), ['.claude', '.gitignore', 'AGENTS.md', 'CLAUDE.md', 'Core', 'Drivers', 'MDK-ARM'])
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})

for (const library of ['HAL', 'LL']) {
  test(`the ${library} Core matches the V3 baseline`, () => {
    const projectRoot = temporaryDirectory()
    try {
      const baselines = JSON.parse(readFileSync(join(here, 'fixtures', 'f072e-v3-core-sha256.json'), 'utf8'))
      create({ request: request(projectRoot, { library }), packRoot: fixturePack, dataRoot: fixtureData })
      const expected = baselines[library]
      const output = ['INC', 'SRC'].flatMap(dir =>
        readdirSync(join(projectRoot, 'Core', dir)).map(name => `Core/${dir}/${name}`))
      const system = 'Core/SRC/system_py32f072e.c'
      assert.deepEqual(output.sort(), [...Object.keys(expected), system].sort())
      assert.deepEqual(readFileSync(join(projectRoot, system)),
        readFileSync(join(fixtureSdk, 'Templates/PY32F072Exx_Templates/Src/system_py32f072e.c')))
      for (const [path, digest] of Object.entries(expected)) {
        const normalized = readFileSync(join(projectRoot, path), 'utf8').replaceAll('\r\n', '\n')
        assert.equal(createHash('sha256').update(normalized).digest('hex'), digest, path)
      }
    } finally {
      rmSync(projectRoot, { recursive: true, force: true })
    }
  })
}

test('the R1BT7-E HAL/Keil template is relocatable and bound to its preview', () => {
  const temporary = temporaryDirectory('mcustudio-keil-template-')
  const dataRoot = join(temporary, 'knowledge')
  const sdkRoot = join(temporary, 'PY32F072E_Firmware_V1.1.2')
  const projectRoot = join(temporary, 'new project')
  const driver = 'Drivers/PY32F072E_HAL_Driver/Src'
  try {
    const packRoot = join(temporary, 'template')
    cpSync(fixtureData, dataRoot, { recursive: true })
    for (const folder of ['core', 'ide']) cpSync(join(fixturePack, folder), join(packRoot, folder), { recursive: true })
    cpSync(fixtureSdk, sdkRoot, { recursive: true })
    writeFileSync(join(sdkRoot, driver, 'py32f072e_hal_exti.c'), '/* HAL EXTI fixture */\n')
    const input = {
      packRoot,
      dataRoot,
      request: request(projectRoot, {
        part: 'PY32F072R1BT7-E', package: 'LQFP64', projectName: 'Board & Demo', sdkRoot,
        driverCopy: 'all', stack: undefined, heap: undefined,
      }),
    }
    const preview = plan(input)
    assert.deepEqual(preview.projectDescriptor.project.stack, { minBytes: 512, heapBytes: 256 })
    const project = preview.files.find(file => file.role === 'ide-project')
    assert.equal(project.source.base, 'template')
    const template = join(packRoot, project.source.path)
    const originals = readFileSync(template, 'utf8')
    writeFileSync(template, `${originals}\n<!-- template edited -->\n`)
    assert.throws(() => create({
      ...input, request: { ...input.request, expectedPlanHash: preview.planHash },
    }), hasCode('plan_mismatch'))
    assert.equal(existsSync(projectRoot), false)
    writeFileSync(template, originals)
    const profilePath = join(dataRoot, 'project/profiles/PY32F072E.json')
    const profileBytes = readFileSync(profilePath)
    const profile = JSON.parse(profileBytes)
    profile.codegen.hal.oscillators.HSE += 1
    writeFileSync(profilePath, JSON.stringify(profile))
    assert.throws(() => create({
      ...input, request: { ...input.request, expectedPlanHash: preview.planHash },
    }), hasCode('plan_mismatch'))
    writeFileSync(profilePath, profileBytes)

    const approved = { ...input, request: { ...input.request, expectedPlanHash: preview.planHash } }
    assert.equal(create(approved).planHash, preview.planHash)
    assert.deepEqual(verify(approved).gaps, [])
    const main = readFileSync(join(projectRoot, 'Core/SRC/main.c'), 'utf8')
    assert.match(main, /\bHAL_Init\(\);[\s\S]*\bStudio_RCC_Init\(\);[\s\S]*\bStudio_GPIO_Init\(\);/)
    assert.match(readFileSync(join(projectRoot, 'Core/SRC/rcc.c'), 'utf8'), /RCC_HSICALIBRATION_8MHz/)
    for (const file of ['Core/SRC/gpio.c', 'Core/INC/gpio.h', 'Core/INC/rcc.h']) {
      assert.ok(existsSync(join(projectRoot, file)), file)
    }
    const xmlPath = join(projectRoot, project.target)
    const xml = readFileSync(xmlPath, 'utf8')
    const options = readFileSync(join(projectRoot, preview.ide.projectOptions), 'utf8')
    assert.match(xml, /xsi:noNamespaceSchemaLocation="project_projx\.xsd"/)
    assert.match(options, /<pMon>BIN\\CMSIS_AGDI\.dll<\/pMon>/)
    for (const content of [xml, options]) {
      assert.match(content, /<TargetName>Board &amp; Demo<\/TargetName>/)
      assert.doesNotMatch(content, /\{\{|F072E_Legacy_Blank/)
    }
    assert.deepEqual(preview.groups.map(group => group.name), [
      'Application/MDK-ARM', 'Application/User/Core', 'Drivers/CMSIS', 'Drivers/PY32F072E_HAL_Driver',
    ])
    assert.deepEqual(preview.groups[1].files, [
      '../Core/SRC/main.c', '../Core/SRC/rcc.c', '../Core/SRC/gpio.c',
      '../Core/SRC/py32f072e_it.c', '../Core/SRC/py32f072e_hal_msp.c',
    ])
    const filePaths = Array.from(xml.matchAll(/<FilePath>([^<]+)<\/FilePath>/g), match => match[1].replaceAll('\\', '/').replace(/^\.\//, ''))
    assert.deepEqual(filePaths, preview.groups.flatMap(group => group.files))
    for (const file of filePaths) assert.ok(!isAbsolute(file) && existsSync(resolve(dirname(xmlPath), file)), file)
    assert.ok(filePaths.includes(`../${driver}/py32f072e_hal_exti.c`))
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
})

test('create rejects a non-empty project root without writing', () => {
  const projectRoot = temporaryDirectory()
  try {
    writeFileSync(join(projectRoot, 'keep.txt'), 'user file')
    assert.throws(() => create({ request: request(projectRoot), packRoot: fixturePack, dataRoot: fixtureData }), hasCode('not_empty'))
    assert.deepEqual(readdirSync(projectRoot), ['keep.txt'])
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})

test('create rollback preserves concurrent user files', () => {
  const projectRoot = temporaryDirectory()
  try {
    let writes = 0
    assert.throws(() => create({
      request: request(projectRoot),
      packRoot: fixturePack, dataRoot: fixtureData,
      testHooks: {
        beforeWrite: () => {
          writes += 1
          if (writes === 4) {
            writeFileSync(join(projectRoot, 'user.txt'), 'user file', 'utf8')
            throw new Error('injected failure')
          }
        },
      },
    }), /injected failure/)
    assert.equal(readFileSync(join(projectRoot, 'user.txt'), 'utf8'), 'user file')
    assert.deepEqual(readdirSync(projectRoot), ['user.txt'])
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})

test('create writes Makefile, CMake, EIDE and IAR skeletons', () => {
  const cases = [
    { toolchain: 'Makefile', files: ['Makefile', 'startup_py32f072exx.s', 'py32f072exb.ld'] },
    { toolchain: 'CMake', files: ['CMakeLists.txt', 'CMakePresets.json', 'cmake/arm-none-eabi.cmake'] },
    { toolchain: 'EIDE', files: ['EIDE/demo.code-workspace', 'EIDE/.eide/eide.json', 'EIDE/Makefile'] },
    { toolchain: 'IAR', files: ['EWARM/demo.ewp', 'EWARM/demo.eww', 'EWARM/startup_py32f072exx.s'] },
  ]
  for (const item of cases) {
    const projectRoot = temporaryDirectory()
    try {
      const result = create({
        request: request(projectRoot, { toolchain: item.toolchain }),
        packRoot: fixturePack, dataRoot: fixtureData,
      })
      assert.equal(result.status, 'ok', item.toolchain)
      for (const file of item.files) assert.ok(existsSync(join(projectRoot, file)), `${item.toolchain}: ${file}`)
      if (item.toolchain === 'CMake') assert.ok(result.files.some((file) => file.path === 'cmake/arm-none-eabi.cmake'))
      if (item.toolchain === 'Makefile' || item.toolchain === 'EIDE') {
        const makefile = readFileSync(join(projectRoot, item.toolchain === 'EIDE' ? 'EIDE/Makefile' : 'Makefile'), 'utf8')
        assert.ok(makefile.includes('\n.SUFFIXES:\n'), `${item.toolchain} must disable implicit suffix rules`)
        assert.ok(makefile.includes('\n$(BUILD_DIR)/$(TARGET).elf: $(OBJECTS) $(LDSCRIPT) $(BUILD_FILE)\n'), item.toolchain)
      }
      const verifyRequest = { ...request(projectRoot, { toolchain: item.toolchain }), expectedPlanHash: result.planHash }
      const verified = verify({ request: verifyRequest, packRoot: fixturePack, dataRoot: fixtureData })
      assert.deepEqual(verified.gaps, [], item.toolchain)
      const ideFile = item.files[0]
      const compilationInputs = readFileSync(join(projectRoot, ideFile === 'EIDE/demo.code-workspace' ? 'EIDE/Makefile' : ideFile), 'utf8')
      for (const name of ['rcc.c', 'gpio.c']) assert.ok(compilationInputs.includes(name), `${item.toolchain}: ${name}`)
      const linker = result.files.find((file) => file.role === 'linker')
      assert.ok(linker, item.toolchain)
      const linkerPath = join(projectRoot, linker.path)
      const linkerText = readFileSync(linkerPath, 'utf8')
      assert.match(linkerText, /0x00000200;/)
      assert.match(linkerText, /0x00000100;/)
      writeFileSync(linkerPath, linkerText.replace('0x00000200;', '0x00000000;'))
      assert.deepEqual(verify({ request: verifyRequest, packRoot: fixturePack, dataRoot: fixtureData }).gaps,
        [`${linker.path}: stack/heap patch mismatch`], item.toolchain)
    } finally {
      rmSync(projectRoot, { recursive: true, force: true })
    }
  }
})

test('Makefile builds registered sources and produces a portable HEX filename', (t) => {
  const projectRoot = temporaryDirectory()
  t.after(() => rmSync(projectRoot, { recursive: true, force: true }))
  create({
    request: request(projectRoot, { toolchain: 'Makefile', projectName: '串口 USB #1 & demo' }),
    packRoot: fixturePack, dataRoot: fixtureData,
  })
  const makefile = readFileSync(join(projectRoot, 'Makefile'), 'utf8')
  assert.match(makefile, /^TARGET = USB_1_demo$/m)
  assert.ok(makefile.includes('$(addsuffix .o,$(C_SOURCES) $(ASM_SOURCES))'))
  assert.ok(makefile.includes('$(BUILD_DIR)/%.c.o: $(SOURCE_ROOT)/%.c'))
  assert.ok(makefile.includes('$(BUILD_DIR)/%.s.o: $(SOURCE_ROOT)/%.s'))
  assert.ok(makefile.includes('-include $(OBJECTS:.o=.d)'))
  assert.ok(makefile.includes('all: $(BUILD_DIR)/$(TARGET).hex'))
  assert.ok(makefile.includes('$(OBJCOPY) -O ihex $< $@'))
})

test('verify detects Makefile, startup vector and FLASH layout drift after approved creation', (t) => {
  const projectRoot = temporaryDirectory()
  t.after(() => rmSync(projectRoot, { recursive: true, force: true }))
  const input = { request: request(projectRoot, { toolchain: 'Makefile' }), packRoot: fixturePack, dataRoot: fixtureData }
  const result = create(input)
  input.request.expectedPlanHash = result.planHash
  for (const path of ['Makefile', 'startup_py32f072exx.s', 'py32f072exb.ld']) {
    const target = join(projectRoot, path)
    const original = readFileSync(target, 'utf8')
    writeFileSync(target, original + '\n')
    assert.equal(verify(input).status, 'verify_failed', path)
    writeFileSync(target, original)
  }
  assert.deepEqual(verify(input).gaps, [])
})

test('CMake configures a portable firmware target and tracks the linker script', (t) => {
  const projectRoot = temporaryDirectory()
  t.after(() => rmSync(projectRoot, { recursive: true, force: true }))
  create({
    request: request(projectRoot, { toolchain: 'CMake', projectName: '串口 USB #1 & demo' }),
    packRoot: fixturePack, dataRoot: fixtureData,
  })
  const cmake = readFileSync(join(projectRoot, 'CMakeLists.txt'), 'utf8')
  assert.match(cmake, /^project\(USB_1_demo LANGUAGES C ASM\)$/m)
  assert.match(cmake, /LINK_DEPENDS.*py32f072exb\.ld/)
  assert.match(cmake, /COMMAND "\$\{CMAKE_OBJCOPY\}" -O ihex/)
})

test('IAR stores source registration, macros, includes and ICF in an ARM Debug configuration', (t) => {
  const projectRoot = temporaryDirectory()
  t.after(() => rmSync(projectRoot, { recursive: true, force: true }))
  create({
    request: request(projectRoot, { toolchain: 'IAR' }),
    packRoot: fixturePack, dataRoot: fixtureData,
  })
  const project = readFileSync(join(projectRoot, 'EWARM/demo.ewp'), 'utf8')
  assert.match(project, /<configuration>\s*<name>Debug<\/name>\s*<toolchain>\s*<name>ARM<\/name>\s*<\/toolchain>/)
  assert.match(project, /<name>CoreVariant<\/name><version>33<\/version><state>35<\/state>/)
  assert.match(project, /<name>OGCoreOrChip<\/name><state>1<\/state>/)
  assert.match(project, /<name>OGChipSelectEditMenu<\/name><state>PY32F072ExB\tPuya PY32F072ExB<\/state>/)
  const debuggerOptions = readFileSync(join(projectRoot, 'EWARM', 'demo.ewd'), 'utf8')
  assert.match(debuggerOptions, /<configuration>\s*<name>Debug<\/name>/)
  assert.match(debuggerOptions, /<name>OCDynDriverList<\/name><state>CMSISDAP_ID<\/state>/)
  assert.match(debuggerOptions, /<name>CMSISDAPInterfaceRadio<\/name><state>1<\/state>/)
  assert.match(debuggerOptions, /<name>UseFlashLoader<\/name><state>1<\/state>/)
  assert.match(debuggerOptions, /<name>FlashLoadersV3<\/name><state>\$TOOLKIT_DIR\$\\config\\flashloader\\Puya\\FlashPY32F072ExB\.board<\/state>/)
  assert.match(project, /<name>ICCARM<\/name>[^]*?<name>CCDefines<\/name><state>USE_HAL_DRIVER<\/state><state>PY32F072ExB<\/state>/)
  assert.match(project, /<name>CCIncludePath2<\/name>[^<]*(?:<state>[^<]*<\/state>)+/)
  assert.match(project, /<name>ILINK<\/name>[^]*?<name>IlinkIcfOverride<\/name><state>1<\/state>/)
  assert.match(project, /<name>IlinkIcfFile<\/name><state>\$PROJ_DIR\$\\py32f072exB_flash\.icf<\/state>/)
  assert.match(project, /<name>\$PROJ_DIR\$\\\.\.\\Core\\SRC\\rcc\.c<\/name>/)
})

for (const [toolchain, paths] of [
  ['CMake', ['CMakeLists.txt', 'CMakePresets.json', 'cmake/arm-none-eabi.cmake']],
  ['IAR', ['EWARM/demo.ewp', 'EWARM/demo.eww', 'EWARM/demo.ewd', 'EWARM/py32f072exB_flash.icf']],
]) {
  test(`verify rejects drift in approved ${toolchain} project files`, (t) => {
    const projectRoot = temporaryDirectory()
    t.after(() => rmSync(projectRoot, { recursive: true, force: true }))
    const input = { request: request(projectRoot, { toolchain }), packRoot: fixturePack, dataRoot: fixtureData }
    const result = create(input)
    input.request.expectedPlanHash = result.planHash
    for (const path of paths) {
      const target = join(projectRoot, path)
      const original = readFileSync(target, 'utf8')
      writeFileSync(target, original + '\n')
      assert.equal(verify(input).status, 'verify_failed', path)
      writeFileSync(target, original)
    }
    assert.deepEqual(verify(input).gaps, [])
  })
}

test('create rejects a stale plan hash before writing', () => {
  const projectRoot = temporaryDirectory()
  try {
    const planned = plan({ request: request(projectRoot), packRoot: fixturePack, dataRoot: fixtureData })
    assert.throws(
      () => create({
        request: request(projectRoot, { expectedPlanHash: `sha256:${'0'.repeat(64)}` }),
        packRoot: fixturePack, dataRoot: fixtureData,
      }),
      hasCode('plan_mismatch'),
    )
    assert.ok(planned.planHash.startsWith('sha256:'))
    assert.deepEqual(readdirSync(projectRoot), [])
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})

test('verify accepts a generated MDK skeleton and scan detects it', () => {
  const projectRoot = temporaryDirectory()
  try {
    create({ request: request(projectRoot), packRoot: fixturePack, dataRoot: fixtureData })
    const verified = verify({ request: request(projectRoot), packRoot: fixturePack, dataRoot: fixtureData })
    assert.equal(verified.status, 'ok')
    assert.ok(verified.checks.every((check) => check.status === 'ok'))
    const scanned = scan({ request: { projectRoot } })
    assert.equal(scanned.status, 'ok')
    assert.deepEqual(scanned.toolchains, ['MDK-ARM'])
    assert.ok(scanned.sourceDirs.includes('Core/SRC'))
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})

test('verify reports a missing generated file without writing', () => {
  const projectRoot = temporaryDirectory()
  try {
    create({ request: request(projectRoot), packRoot: fixturePack, dataRoot: fixtureData })
    rmSync(join(projectRoot, 'Core', 'SRC', 'main.c'))
    const before = readdirSync(projectRoot).sort()
    const verified = verify({ request: request(projectRoot), packRoot: fixturePack, dataRoot: fixtureData })
    assert.equal(verified.status, 'verify_failed')
    assert.ok(verified.gaps.some((gap) => gap.includes('Core/SRC/main.c')))
    assert.deepEqual(readdirSync(projectRoot).sort(), before)
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})

test('approved MDK verification rejects edits to generated IDE settings and scatter', () => {
  const projectRoot = temporaryDirectory()
  try {
    const options = { request: request(projectRoot), packRoot: fixturePack, dataRoot: fixtureData }
    const created = create(options)
    const approved = { ...options, request: { ...options.request, expectedPlanHash: created.planHash } }
    assert.equal(verify(approved).status, 'ok')
    for (const [relative, from, to] of [
      ['MDK-ARM/demo.uvprojx', '<CreateHexFile>1', '<CreateHexFile>0'],
      ['MDK-ARM/demo.uvprojx', 'USE_HAL_DRIVER', 'USE_WRONG_DRIVER'],
      ['MDK-ARM/demo.sct', 'LR_IROM1 0x08000000', 'LR_IROM1 0x08002000'],
    ]) {
      const path = join(projectRoot, relative)
      const original = readFileSync(path, 'utf8')
      assert.ok(original.includes(from))
      writeFileSync(path, original.replace(from, to))
      assert.deepEqual(verify(approved).gaps, [`${relative}: generated MDK file differs from the approved plan`])
      writeFileSync(path, original)
    }
  } finally {
    rmSync(projectRoot, { recursive: true, force: true })
  }
})

test('generated rules and Hook are planned, verified and usable', () => {
  for (const library of ['HAL', 'LL']) {
    const projectRoot = temporaryDirectory()
    try {
      const options = { request: request(projectRoot, { library }), packRoot: fixturePack, dataRoot: fixtureData }
      const preview = plan(options)
      const files = ['AGENTS.md', 'CLAUDE.md', '.claude/settings.json', '.claude/hooks/check-peripheral.cjs']
      for (const target of files) assert.equal(preview.files.find(file => file.target === target)?.includeInProject, false, target)
      const approved = { ...options, request: { ...options.request, expectedPlanHash: preview.planHash } }
      create(approved)
      assert.equal(readFileSync(join(projectRoot, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n')
      const rules = readFileSync(join(projectRoot, 'AGENTS.md'), 'utf8')
      assert.match(rules, /HAL 工程/)
      assert.match(rules, /LL 工程/)
      assert.equal(verify(approved).status, 'ok')
      const uart = join(projectRoot, 'Core/SRC/usart.c')
      const common = join(projectRoot, 'Core/SRC/common.c')
      const callback = 'void HAL_UART_MspInit(UART_HandleTypeDef *uart) {}'
      const run = (filePath = uart, inputPath = filePath) => {
        const result = JSON.parse(execFileSync(process.execPath, [join(projectRoot, files[3])], {
          cwd: projectRoot,
          input: JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: 'Write', cwd: projectRoot,
            tool_input: { file_path: inputPath }, tool_response: { filePath } }),
        }))
        if (result.hookSpecificOutput === undefined) return { status: 'skipped' }
        if (result.hookSpecificOutput.additionalContext === undefined) return { status: 'passed' }
        return JSON.parse(result.hookSpecificOutput.additionalContext)
      }
      writeFileSync(uart, library === 'HAL' ? callback : '/* LL */')
      writeFileSync(common, '/* common MSP */')
      assert.equal(run().status, library === 'HAL' ? 'passed' : 'skipped')
      assert.equal(run(null, uart).status, library === 'HAL' ? 'passed' : 'skipped')
      assert.match(run(uart, common).diagnostics[0].message, /回执路径不一致/u)
      assert.match(run(join(projectRoot, '..')).diagnostics[0].message, /写入路径超出工程/u)
      if (library === 'HAL') {
        writeFileSync(common, '/* HAL_UART_MspInit() {} */\n' + callback)
        assert.equal(run(common).status, 'diagnostic')
        assert(run(common).diagnostics.some(row => row.file === 'Core/SRC/common.c' && row.line === 2 && /重复/.test(row.message)))
        writeFileSync(uart, 'void HAL_UART_MspInit(UART_HandleTypeDef *uart);')
        assert(run(common).diagnostics.some(row => /usart\.c/.test(row.message)))
        writeFileSync(common, '#if SOME_MACRO\n' + callback + '\n#endif\n')
        assert.equal(run(common).status, 'not_checked')
        writeFileSync(common, '/* no callbacks */')
        writeFileSync(uart, callback)
        assert.equal(run().status, 'passed')

        const peripherals = [
          ['HAL_ADC_MspInit', 'ADC', 'adc'], ['HAL_I2C_MspDeInit', 'I2C', 'i2c'],
          ['HAL_SPI_MspInit', 'SPI', 'spi'], ['HAL_TIM_PWM_MspInit', 'TIM', 'tim'],
          ['HAL_TIMEx_HallSensor_MspDeInit', 'TIM', 'tim'], ['HAL_USART_MspInit', 'USART', 'usart'],
        ]
        for (const [symbol, type, module] of peripherals) {
          const definition = `void ${symbol}(${type}_HandleTypeDef *handle) {}`
          const target = join(projectRoot, `Core/SRC/${module}.c`)
          writeFileSync(common, definition)
          const wrong = run(common)
          assert.equal(wrong.status, 'diagnostic', symbol)
          assert(wrong.diagnostics.some(row => row.message.includes(`${symbol} 应定义在 ${module}.c`)), symbol)
          writeFileSync(target, (existsSync(target) ? readFileSync(target, 'utf8') + '\n' : '') + definition)
          assert(run(common).diagnostics.some(row => row.message.includes(`${symbol} 存在重复定义`)), symbol)
          writeFileSync(common, '/* callback moved */')
          assert.equal(run(target).status, 'passed', symbol)
        }
        writeFileSync(common, 'void HAL_Unknown_MspInit(void *handle) {}')
        const unknown = run(common)
        assert.equal(unknown.status, 'not_checked')
        assert(unknown.diagnostics.some(row => /HAL_Unknown_MspInit.*归属/u.test(row.message)))
      }
      writeFileSync(join(projectRoot, 'CLAUDE.md'), '@AGENTS.md\nextra\n')
      assert.equal(verify(approved).status, 'verify_failed')
    } finally {
      rmSync(projectRoot, { recursive: true, force: true })
    }
  }
})
