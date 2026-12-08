const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { query } = require('../../../../../tools/query/query.cjs')

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const series = 'PY32F072E'
const sampleRoot = path.join(__dirname, '..')
const pack = path.join(sampleRoot, 'data')
const manifest = readJson(path.join(pack, 'manifest.json'))
const packageVersion = manifest.version
const nonPeripheralTypes = new Set(['RCC', 'SYS', 'GPIO', 'DMA', 'NVIC', 'FreeRTOS', 'USB_DEVICE'])
const params = (device, instance, selections) => {
  const result = query(pack, { packageVersion, device, instance, action: 'parameters', selections })
  assert.equal(result.status, 'ok', JSON.stringify(result))
  return result.data.parameters
}

function compareResources(repo, device) {
  const deviceRoot = path.join(pack, 'devices', device)
  const deviceFiles = path.join(repo, 'v3', 'chip', series, device)
  const rawPins = require(path.join(deviceFiles, 'pins.cjs')).pins
  const { pins, package: packageName } = readJson(path.join(deviceRoot, 'pins.json'))
  const info = require(path.join(deviceFiles, 'info.cjs'))
  assert.equal(packageName, info.packageName)
  assert.equal(readJson(path.join(deviceRoot, 'info.json')).package, packageName)
  assert.deepEqual(query(pack, { packageId: manifest.id, packageVersion, package: packageName, device, action: 'info' }).data,
    readJson(path.join(deviceRoot, 'info.json')))
  assert.deepEqual(pins.map(({ number, pad }) => [number, pad]), rawPins.map(({ num, name }) => [num, name]))
  for (const [index, row] of rawPins.entries()) {
    const observed = pins[index].functions?.map(({ signal, value, shareGroup }) => [signal, value, shareGroup])
    const expected = row.af?.map(({ name, value, share_group: group }) => [name, value, group])
    assert.deepEqual(observed, expected, row.name)
  }

  const nvic = require(path.join(deviceFiles, 'nvic.cjs'))
  const { vectors } = readJson(path.join(deviceRoot, 'nvic.json'))
  assert.deepEqual(Object.keys(vectors), Object.keys(nvic))
  for (const [key, vector] of Object.entries(vectors)) assert.deepEqual(vector.instances, nvic[key].ip_names ?? [])

  const ui = require(path.join(deviceFiles, 'ui.cjs'))
  const expectedInstances = Object.fromEntries(Object.entries(ui)
    .filter(([category]) => !category.startsWith('_'))
    .flatMap(([, group]) => Object.entries(group))
    .filter(([, entry]) => !nonPeripheralTypes.has(entry.ip_type))
    .map(([name, entry]) => [name, entry.ip_type]))
  const { instances } = readJson(path.join(deviceRoot, 'ips.json'))
  assert.deepEqual(Object.fromEntries(Object.entries(instances).map(([name, entry]) => [name, entry.ipType])),
    expectedInstances, device + ' peripheral instances')

  const source = require(path.join(repo, 'v3', 'ips', 'DMA', 'ui', '1.0.cjs'))
  const { channels, requests } = readJson(path.join(deviceRoot, 'dma.json'))
  const expectedRequests = Object.keys(source.dma_channel_maps).filter((name) => Object.hasOwn(expectedInstances, name))
  assert.deepEqual(Object.keys(requests).sort(), expectedRequests.sort(), device + ' DMA instances')
  for (const channel of channels) assert.equal(channel.irq, source.dma_channel_it_maps[channel.name])
  for (const [instance, entries] of Object.entries(requests)) {
    assert.deepEqual(entries.map(({ request }) => request), Object.keys(source.dma_channel_maps[instance]))
    for (const row of entries) {
      const reference = source.dma_channel_maps[instance][row.request]
      assert.equal(row.hal, reference.map_hal)
      assert.equal(row.ll, reference.map_ll)
      assert.equal(row.transfer, reference.direction.value)
    }
  }
  return {
    peripheralInstances: Object.keys(expectedInstances).length,
    dmaRequests: Object.values(requests).reduce((count, entries) => count + entries.length, 0)
  }
}

function loadRendererSignalHook(appRoot) {
  const ts = require(path.join(appRoot, 'node_modules', 'typescript'))
  const utils = path.join(appRoot, 'src', 'renderer', 'src', 'utils')
  const runner = path.join(utils, 'chip-template-run')
  let hook
  const eventChannel = { _ctx: { on: (event, callback) => {
    assert.equal(event, 'ChipRender:ipLoad_after')
    hook = callback
  } } }

  function load(file, requireModule) {
    // Supply the production flag outside Vite. The renderer hook itself runs below.
    const source = fs.readFileSync(file, 'utf8').replaceAll('import.meta.env.DEV', 'false')
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    })
    const mod = { exports: {} }
    new Function('module', 'exports', 'require', 'appEventChannel', outputText)(
      mod, mod.exports, requireModule, eventChannel
    )
    return mod.exports
  }

  const tools = load(path.join(utils, 'tools2.ts'), (name) => name === 'electron' ? {} : require(name))
  const signalPins = load(path.join(runner, 'signalPins.ts'), require)
  load(path.join(runner, 'syntaxSugar.ts'), (name) => {
    if (name === '../tools') return tools
    if (name === './signalPins') return signalPins
    throw new Error('Unexpected renderer dependency: ' + name)
  })
  assert.equal(typeof hook, 'function')
  return hook
}

function runSignalHook(hook, name, mode, pins) {
  hook({
    $rootName: name,
    exports: { MODE: mode },
    $deps: { GPIO: {}, $pins: { pins }, _i18n_t: (value) => value }
  })
}

function compareRenderer(repo, hook, device, loaded, instances) {
  const { pins } = require(path.join(repo, 'v3', 'chip', series, device, 'pins.cjs'))
  const fields = ['Mode', 'HardwareFlowControl']
  let optionLists = 0
  for (const instance of Object.keys(instances)) {
    const mode = Object.fromEntries(fields.map((field) => [
      field,
      {
        type: loaded[instance][field].type,
        options: loaded[instance][field].options.map(({ value, signals }) => ({ value, ...(signals && { signals }) }))
      }
    ]))
    runSignalHook(hook, instance, mode, pins)
    const { data } = query(pack, { packageVersion, device, instance, action: 'resolve' })
    assert.deepEqual(Object.keys(data.resources.pins).sort(), [...new Set(mode.$signalsAll)].sort(), instance)
    for (const field of fields) {
      assert.deepEqual(data.parameters[field].options.map(({ value }) => value), mode[field].options.map(({ value }) => value), instance + '.' + field)
      optionLists++
    }
  }

  const mode = { Mode: { type: 'select', options: [
    { label: 'Synchronous', value: 'sync', signals: ['TX', 'CK'] },
    { value: 'absolute', signals: [' =FIXTURE_RX '] }
  ] } }
  runSignalHook(hook, 'USART1', mode, [{ af: [{ name: 'USART1_TX' }, { name: 'FIXTURE_RX' }] }])
  assert.deepEqual(mode.Mode.options.map(({ value }) => value), ['absolute'])
  assert.deepEqual(mode.$signalsAll, ['FIXTURE_RX'])
  return { rendererInstances: Object.keys(instances).length, rendererOptionLists: optionLists, rendererMissingAfFixture: true }
}

function compareTimRuntime(device, loaded) {
  const counterFields = new Set(['Prescaler', 'CounterMode', 'CounterPeriod', 'InternalClockDivision', 'RepetitionCounter', 'AutoReloadPreload'])
  for (const instance of ['TIM1', 'TIM2', 'TIM3', 'TIM6']) {
    const definitions = params(device, instance, {})
    const reference = loaded[instance]
    assert.ok(reference, 'TIM runtime.' + instance)
    for (const [field, actual] of Object.entries(definitions)) {
      if (!counterFields.has(field)) continue
      assert.ok(reference[field], instance + '.' + field)
      if (actual.options) {
        const available = new Set(actual.options.map(({ value }) => value))
        assert.deepEqual(actual.options.map(({ value }) => value),
          reference[field].options.filter(({ value }) => available.has(value)).map(({ value }) => value), instance + '.' + field)
      }
      assert.equal(String(actual.templateInitial), String(reference[field].value), instance + '.' + field)
      if (actual.max !== undefined) assert.equal(String(actual.max), String(reference[field].max), instance + '.' + field + '.max')
    }
  }
  return { timInstances: 9 }
}

function compareI2CRuntime(device, loaded) {
  const definitions = params(device, 'I2C1', {})
  const reference = loaded.I2C1
  for (const field of ['Mode', 'I2CSpeedMode', 'ClockSpeed', 'DutyCycle', 'NoStretchMode', 'AddressingMode', 'DualAddressMode', 'OwnAddress1', 'OwnAddress2', 'GeneralCallMode']) {
    const actual = definitions[field]
    assert.ok(actual, 'I2C1.' + field)
    assert.ok(reference[field], 'I2C1 runtime.' + field)
    if (actual.options) {
      const available = new Set(actual.options.map(({ value }) => value))
      assert.deepEqual(actual.options.map(({ value }) => value),
        reference[field].options.filter(({ value }) => available.has(value)).map(({ value }) => value), field)
    }
    if (field === 'I2CSpeedMode') continue
    const rawValue = reference[field].value
    const referenceValue = typeof rawValue === 'string' && /^0x/i.test(rawValue)
      ? Number.parseInt(rawValue, 16)
      : typeof rawValue === 'string' && /^\d+$/.test(rawValue)
        ? Number(rawValue)
        : rawValue
    assert.equal(String(actual.templateInitial), String(referenceValue), field)
  }
  return { i2cInstances: 2 }
}

function compareSpiRuntime(device, loaded) {
  const definitions = params(device, 'SPI1', {})
  const reference = loaded.SPI1
  for (const field of ['Mode', 'NSSMode', 'FirstBit', 'DataSize', 'BaudRatePrescaler', 'CLKPolarity', 'CLKPhase']) {
    const actual = definitions[field]
    assert.ok(actual, 'SPI1.' + field)
    assert.ok(reference[field], 'SPI1 runtime.' + field)
    const available = new Set(actual.options.map(({ value }) => value))
    assert.deepEqual(actual.options.map(({ value }) => value),
      reference[field].options.filter(({ value }) => available.has(value)).map(({ value }) => value), field)
    if (field === 'CLKPolarity') {
      assert.equal(actual.templateInitial, 'Low')
      continue
    }
    assert.equal(actual.templateInitial, reference[field].value, field)
  }
  return { spiInstances: 2, spiModeOptions: definitions.Mode.options.length }
}

function compareAdcRuntime(device, loaded) {
  const definitions = params(device, 'ADC1', {})
  const reference = loaded.ADC1
  const channels = Object.keys(definitions).filter((field) => /^IN\d+$/.test(field))
  assert.deepEqual(channels, Object.keys(reference.MODE).filter((field) => /^IN\d+$/.test(field)))
  for (const field of channels) {
    assert.equal(definitions[field].templateInitial, reference[field].value, field)
    assert.deepEqual(definitions[field].signals, reference[field].signals, field)
  }
  for (const field of ['VrefBuffer', 'DataAlign', 'Resolution', 'RegularSamplingTime1']) {
    assert.deepEqual(definitions[field].options.map(({ value }) => value),
      reference[field].options.map(({ value }) => value), field)
    assert.equal(definitions[field].templateInitial, reference[field].value, field)
  }
  return { adcChannels: channels.length, adcSamplingOptions: definitions.RegularSamplingTime1.options.length }
}

async function compareRuntime(repo, scratch, hook, device) {
  const deviceRoot = path.join(pack, 'devices', device)
  const runtime = path.join(repo, 'tests', 'v3', 'runtime')
  const { runV3Ui } = require(path.join(runtime, 'run-v3-ui.cjs'))
  const { loadV3Ui, ensureTemplateRuntimeGlobals } = require(path.join(runtime, 'load-v3-ui.cjs'))
  const outputPath = path.join(scratch, device)
  ensureTemplateRuntimeGlobals({ series, chip: device })
  await runV3Ui({ rootPath: repo, targetPath: series + '/' + device, outputPath, echoMessages: false })
  const { global: loaded } = await loadV3Ui({ outputPath, series, chip: device, echoMessages: false })

  let combinations = 0
  let comparisons = 0
  const optionData = (options) => options.map(({ value, signals }) => ({ value, signals }))
  const { instances } = readJson(path.join(deviceRoot, 'ips.json'))
  const usartInstances = Object.fromEntries(Object.entries(instances).filter(([, entry]) => entry.ipType === 'USART'))
  for (const name of Object.keys(usartInstances)) {
    const runtimeIp = loaded[name]
    const definitions = params(device, name, {})
    const fields = Object.entries(definitions)
    assert.equal(fields.length, 21)
    for (const [field, definition] of fields) {
      const reference = runtimeIp[field]
      if (definition.options) {
        const available = new Set(definition.options.map(({ value }) => value))
        assert.deepEqual(optionData(definition.options), optionData(reference.options.filter(({ value }) => available.has(value))), name + '.' + field)
        assert.equal(definition.templateInitial, reference.value, field)
      } else {
        assert.equal(definition.templateInitial, Number(reference.value), field)
        assert.equal(definition.min, Number(reference.min), field)
        assert.equal(definition.max, Number(reference.max), field)
      }
    }

    for (const option of definitions.Mode.options) {
      for (const wakeUp of ['IdleLine', 'AddressMask']) {
        for (const autoBaud of ['Disable', 'Enable']) {
          const selections = { Mode: option.value }
          runtimeIp.Mode.value = option.value
          runtimeIp.WakeUpMethod.value = wakeUp
          runtimeIp.AutoBaudrate.value = autoBaud
          if (runtimeIp.WakeUpMethod.visible) selections.WakeUpMethod = wakeUp
          if (runtimeIp.AutoBaudrate.visible) selections.AutoBaudrate = autoBaud
          const actual = params(device, name, selections)
          for (const [field, definition] of fields) {
            const reference = runtimeIp[field]
            const available = reference.visible !== false && !reference.disabled
            const label = name + '.' + field + ' ' + JSON.stringify(selections)
            assert.equal(actual[field].status, available ? 'available' : 'not_applicable', label)
            if (available && definition.options) {
              const available = new Set(definition.options.map(({ value }) => value))
              assert.deepEqual(optionData(actual[field].options), optionData(reference.options.filter(({ value, disabled }) => available.has(value) && !disabled)), label)
            }
            comparisons++
          }
          combinations++
        }
      }
    }
  }
  const adc = compareAdcRuntime(device, loaded)
  const spi = compareSpiRuntime(device, loaded)
  const i2c = compareI2CRuntime(device, loaded)
  const tim = compareTimRuntime(device, loaded)
  const renderer = hook ? compareRenderer(repo, hook, device, loaded, usartInstances) : {}
  const { pins } = readJson(path.join(deviceRoot, 'pins.json'))
  return {
    combinations, comparisons, pins: pins.length,
    usartInstances: Object.keys(usartInstances).length, adc, spi, i2c, tim, ...renderer
  }
}

function checkExports(repo, scratch) {
  const requiredFiles = [
    ...manifest.coveredIpTypes.map((ipType) => 'ips/' + ipType + '/parameters.json'),
    ...manifest.devices.flatMap((device) =>
      ['info', 'pins', 'ips', 'nvic', 'dma'].map((file) => 'devices/' + device + '/' + file + '.json'))
  ]
  let baseline
  for (const name of ['export-a', 'export-b']) {
    const output = path.join(scratch, name)
    execFileSync(process.execPath, [path.join(sampleRoot, 'scripts', 'export.cjs'), repo, output])
    const jsonFiles = fs.readdirSync(output, { recursive: true })
      .filter((file) => file.endsWith('.json')).map((file) => file.split(path.sep).join('/')).sort()
    if (baseline) assert.deepEqual(jsonFiles, baseline)
    else baseline = jsonFiles
    for (const required of requiredFiles) assert.ok(jsonFiles.includes(required), 'Missing export: ' + required)
    for (const file of jsonFiles) assert.deepEqual(fs.readFileSync(path.join(output, file)), fs.readFileSync(path.join(pack, file)), file)
  }
  return baseline.length
}

async function main() {
  const [repo, app] = process.argv.slice(2)
  assert.ok(repo, 'Usage: node tests/compare-v3.cjs <template-root> [mcustudio-v2m-root]')
  const templateRoot = fs.realpathSync(repo)
  const temp = fs.realpathSync(os.tmpdir())
  const scratch = fs.mkdtempSync(path.join(temp, 'mcu-dd10-compare-'))
  try {
    const files = checkExports(templateRoot, scratch)
    const devices = {}
    const hook = app ? loadRendererSignalHook(fs.realpathSync(app)) : undefined
    for (const device of manifest.devices) {
      devices[device] = { ...compareResources(templateRoot, device), ...await compareRuntime(templateRoot, scratch, hook, device) }
    }
    console.log(JSON.stringify({ exportedJsonFiles: files, matchingExports: 2, devices }, null, 2))
  } finally {
    if (path.dirname(scratch) === temp && path.basename(scratch).startsWith('mcu-dd10-compare-')) {
      fs.rmSync(scratch, { recursive: true, force: true })
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

