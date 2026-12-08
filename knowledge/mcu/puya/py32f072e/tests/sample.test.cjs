const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const { query } = require('../../../../../tools/query/query.cjs')
const { skill } = require('../module.json')

const packPath = path.join(__dirname, '..', 'data')
const target = { device: 'PY32F072R1BT7-E', packageVersion: skill.version }
const call = (request) => query(packPath, { ...target, ...request })
const measured = (pclkHz, extra = {}) => ({ clock: { measured: { pclkHz, ...extra } } })

function buildEvidence(overrides = {}) {
  return {
    command: 'UV4 -b demo.uvprojx', exitCode: 0, artifact: 'build/demo.axf',
    artifactSha256: 'sha256:' + 'a'.repeat(64), sourceManifestSha256: 'sha256:' + 'b'.repeat(64),
    ...overrides,
  }
}

test('applies whole-parameter overrides and matches profile identity', () => {
  const list = call({ action: 'instances' })
  for (const instance of [
    'USART1', 'USART2', 'USART3', 'USART4', 'ADC1', 'SPI1', 'SPI2', 'I2C1', 'I2C2',
    'TIM1', 'TIM2', 'TIM3', 'TIM6', 'TIM7', 'TIM14', 'TIM15', 'TIM16', 'TIM17'
  ]) assert.ok(list.data[instance], instance)
  const modes = (instance) => call({ action: 'parameters', instance }).data.parameters.Mode.options
  assert.equal(modes('USART1').length, 9)
  assert.equal(modes('USART3').length, 5)
  assert.equal(modes('USART4').some(({ value }) => value === 'IRDA'), false)
  assert.equal(call({ action: 'parameters', instance: 'USART3', selections: { Mode: 'IRDA' } }).status, 'unsupported')
  assert.equal(call({ action: 'instances', device: 'PY32F072C1BT6-E' }).status, 'not_covered')
  assert.equal(call({ action: 'instances', packageVersion: '0.2.0' }).status, 'binding_mismatch')
})

test('keeps missing conditions and disabled template initial values distinct', () => {
  const params = (selections) => call({ action: 'parameters', instance: 'USART1', selections }).data.parameters
  const pending = params({ Mode: 'MultiprocessorCommunication' })
  assert.deepEqual(pending.Address.missing, ['WakeUpMethod'])
  assert.deepEqual(params({ Mode: 'SmartCard' }).StopBits.options.map(({ value }) => value), ['0_5', '1_5'])
  assert.equal(Object.hasOwn(params({ Mode: 'SmartCard' }).StopBits, 'templateInitial'), false)
  assert.equal(params({ Mode: 'Asynchronous' }).ClockPolarity.status, 'not_applicable')
  assert.equal(params({ Mode: 'Asynchronous', AutoBaudrate: 'Enable' }).AutoBaudrateMode.status, 'available')
  assert.equal(call({ action: 'parameters', instance: 'USART1', selections: { Mode: 'SmartCard', StopBits: '1' } }).status, 'invalid_value')
})

test('resolves pin candidates and checks selections against supplied occupancy', () => {
  const params = { action: 'pins', instance: 'USART1', selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' } }
  assert.deepEqual(call({ ...params, selections: { Mode: 'Asynchronous', DataDirection: 'RX' } }).missing, ['HardwareFlowControl'])
  const result = call(params)
  assert.deepEqual(Object.keys(result.data.candidates), ['RX'])
  assert.ok(result.data.candidates.RX.some(({ pad, number, af }) => pad === 'PA10' && number === 43 && af === 1))
  const full = call({ ...params, signals: ['TX', 'RX'] })
  assert.ok(full.data.candidates.TX.some(({ pad, number, af }) => pad === 'PA9' && number === 42 && af === 1))
  assert.equal(call({ ...params, selectedPins: { RX: { pad: 'PA10', af: 1 } } }).data.selectionStatus, 'missing_input')
  assert.equal(call({ ...params, selectedPins: { RX: { pad: 'PA10', af: 1 } }, occupiedPins: [] }).data.selectionStatus, 'matches_project_inputs')
  assert.equal(call({ ...params, selectedPins: { RX: { pad: 'PA10', af: 1 } }, occupiedPins: ['PA10'] }).status, 'conflict')
  assert.deepEqual(Object.keys(call({ ...params, selections: { Mode: 'SingleWire', DataDirection: 'RX', HardwareFlowControl: 'disable' } }).data.candidates), ['TX'])
})

test('reports shared IRQs, DMA mapping, and the working clock input', () => {
  const irq = (instance) => call({ action: 'nvic', instance }).data[0]
  assert.equal(irq('USART1').number, 27)
  assert.equal(irq('USART3').name, 'USART3_4_IRQn')
  assert.deepEqual(irq('USART4').instances, ['USART3', 'USART4'])
  const req = { action: 'dma', instance: 'USART2', direction: 'RX' }
  const dma = call(req).data[0]
  assert.equal(dma.request, 'USART2_RD')
  assert.ok(dma.channels.some(({ name, irq }) => name === 'DMA1_Channel2' && irq === 'DMA1_Channel2_3_IRQn'))
  assert.equal(call({ ...req, channel: 'DMA1_Channel2', occupiedChannels: ['DMA1_Channel2'] }).status, 'conflict')
  const rcc = { action: 'rcc', instance: 'USART1', includeFrequency: true }
  assert.equal(call(rcc).status, 'missing_input')
  const clock = call({ ...rcc, ...measured(8000000) }).data
  assert.equal(clock.enableRegister, 'APBENR2')
  assert.deepEqual(clock.clockPath, ['SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'USART1_CLK'])
  assert.equal(clock.frequencyHz, 8000000)
})

test('resolves the optional USART guide', () => {
  const guide = call({ action: 'guide', instance: 'USART2' })
  assert.equal(guide.status, 'ok')
  assert.equal(guide.data.path, 'ips/USART/README.md')
  const doc = fs.readFileSync(path.join(packPath, guide.data.path), 'utf8')
  assert.match(doc, /HAL_UART_Init/)
  assert.match(doc, /HAL_UART_IRQHandler/)
})

test('returns not_covered when a declared guide is absent from the pack', () => {
  const fixture = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mcu-guide-missing-'))
  try {
    fs.cpSync(packPath, fixture, { recursive: true })
    fs.rmSync(path.join(fixture, 'ips', 'USART', 'README.md'))
    const guide = query(fixture, { ...target, action: 'guide', instance: 'USART2' })
    assert.equal(guide.status, 'not_covered')
    const resolved = query(fixture, { ...target, action: 'resolve', instance: 'USART2' })
    assert.equal(resolved.status, 'ok')
    assert.ok(resolved.data.parameters.Mode.options.length > 0)
    assert.ok(resolved.data.resources.pins.USART2_TX.length > 0)
    assert.equal(resolved.data.resources.guide.status, 'not_covered')
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true })
  }
})

test('resolves complete instance parameters and resources in a single query', () => {
  const result = call({ action: 'resolve', instance: 'USART1' })
  assert.equal(result.status, 'ok')
  const { instance, ipType, profile, package: packageName, parameters, resources } = result.data
  assert.deepEqual({ instance, ipType, profile, packageName }, {
    instance: 'USART1', ipType: 'USART', profile: '1.0', packageName: 'LQFP64'
  })
  assert.equal(Object.keys(parameters).length, 21)
  assert.equal(parameters.Mode.options.length, 9)
  assert.equal(Object.hasOwn(result.data, 'evaluation'), false)
  assert.equal(resources.pins.USART1_TX.length, 7)
  assert.ok(resources.pins.USART1_RX.some(({ pad, number, af }) => pad === 'PA10' && number === 43 && af === 1))
  assert.deepEqual(resources.nvic.data.map(({ name }) => name), ['USART1_IRQn'])
  assert.equal(resources.dma.RX.data[0].request, 'USART1_RD')
  assert.equal(resources.dma.TX.data[0].request, 'USART1_WR')
  assert.equal(resources.rcc.data.enableRegister, 'APBENR2')
  assert.equal(resources.guide.data.path, 'ips/USART/README.md')

  const third = call({ action: 'resolve', instance: 'USART3' }).data
  assert.equal(third.parameters.Mode.options.length, 5)
  assert.deepEqual(third.resources.nvic.data[0].instances, ['USART3', 'USART4'])
  assert.equal(third.resources.rcc.data.enableRegister, 'APBENR1')
})

test('preserves definitions while checking an RX-only project selection', () => {
  const request = {
    action: 'resolve',
    instance: 'USART1',
    selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' },
    selectedPins: { RX: { pad: 'PA10', af: 1 } },
    occupiedPins: [],
    clock: { measured: { pclkHz: 8000000 } }
  }
  const { data } = call(request)
  assert.equal(Object.keys(data.parameters).length, 21)
  assert.equal(data.evaluation.parameters.ClockPolarity.status, 'not_applicable')
  assert.deepEqual(Object.keys(data.evaluation.pins.data.candidates), ['RX'])
  assert.equal(data.evaluation.pins.data.selectionStatus, 'matches_project_inputs')
  assert.equal(data.resources.rcc.data.frequencyHz, 8000000)
  assert.equal(call({ ...request, occupiedPins: ['PA10'] }).data.evaluation.pins.status, 'conflict')
  assert.equal(call({ ...request, occupiedPins: 'PA10' }).status, 'invalid_input')

  const partial = call({ action: 'resolve', instance: 'USART1', selections: { Mode: 'Asynchronous' } })
  assert.equal(partial.status, 'ok')
  assert.deepEqual(partial.data.evaluation.pins.missing, ['DataDirection'])
})

test('filters out options when any advertised signal lacks a package AF', () => {
  const temp = fs.realpathSync(os.tmpdir())
  const fixture = fs.mkdtempSync(path.join(temp, 'mcu-dd10-resolve-'))
  try {
    fs.cpSync(packPath, fixture, { recursive: true })
    const pinsPath = path.join(fixture, 'devices', target.device, 'pins.json')
    const pinData = JSON.parse(fs.readFileSync(pinsPath, 'utf8'))
    for (const pin of pinData.pins) {
      if (!pin.functions) continue
      pin.functions = pin.functions.filter(({ signal }) => signal !== 'USART1_CK')
      const rx = pin.functions.find(({ signal }) => signal === 'USART1_RX')
      if (rx) pin.functions.push({ ...rx, signal: 'FIXTURE_RX' })
    }
    fs.writeFileSync(pinsPath, JSON.stringify(pinData))

    const ipsPath = path.join(fixture, 'devices', target.device, 'ips.json')
    const ips = JSON.parse(fs.readFileSync(ipsPath, 'utf8'))
    const definitions = call({ action: 'parameters', instance: 'USART1' }).data.parameters
    const mode = structuredClone(definitions.Mode)
    mode.options.push({ value: 'FixtureAbsolute', signals: ['=FIXTURE_RX'] })
    ips.instances.USART1.parameterOverrides = { Mode: mode }
    fs.writeFileSync(ipsPath, JSON.stringify(ips))

    const request = { ...target, action: 'resolve', instance: 'USART1' }
    const result = query(fixture, request)
    assert.equal(result.status, 'ok')
    const modes = result.data.parameters.Mode.options.map(({ value }) => value)
    assert.ok(modes.includes('Asynchronous'))
    assert.ok(!modes.includes('Synchronous'))
    assert.ok(!modes.includes('SmartCardWithCardClock'))
    assert.ok(modes.includes('FixtureAbsolute'))
    assert.equal(Object.hasOwn(result.data.resources.pins, 'USART1_CK'), false)
    assert.ok(result.data.resources.pins.FIXTURE_RX.some(({ pad }) => pad === 'PA10'))
    assert.equal(query(fixture, { ...request, selections: { Mode: 'Synchronous' } }).status, 'unsupported')
  } finally {
    if (path.dirname(fixture) === temp && path.basename(fixture).startsWith('mcu-dd10-resolve-')) {
      fs.rmSync(fixture, { recursive: true, force: true })
    }
  }
})

test('checks exact package identity and keeps the four package types distinct', () => {
  const packageId = 'puya.py32f072e'
  const packages = [
    ['PY32F072C1BT7-E', 'LQFP48'],
    ['PY32F072C1BU7-E', 'QFN48'],
    ['PY32F072K3BU7-E', 'QFN32'],
    ['PY32F072R1BT7-E', 'LQFP64']
  ]
  for (const [device, packageName] of packages) {
    const request = { action: 'resolve', instance: 'USART1', device, packageId, package: packageName }
    const result = call(request)
    assert.equal(result.status, 'ok', device)
    assert.equal(result.package, packageName)
    assert.equal(result.data.package, packageName)
    for (const [field, value] of [['packageId', 'other'], ['package', 'OTHER'], ['packageVersion', '0.2.0']]) {
      const rejected = call({ ...request, [field]: value })
      assert.equal(rejected.status, 'binding_mismatch')
      assert.equal(rejected.field, field)
    }
  }
})

test('keeps parameter modules aligned with template modules', () => {
  const readProfile = (ipType) => JSON.parse(fs.readFileSync(
    path.join(packPath, 'ips', ipType, 'parameters.json'), 'utf8')).profiles['1.0']
  const usart = readProfile('USART')
  assert.deepEqual(usart.moduleOrder, ['MODE', 'Parameter', 'GPIO', 'NVIC', 'DMA'])
  assert.ok(usart.modules.MODE.parameters.Mode)
  assert.ok(usart.modules.Parameter.groups.BasicParameters.parameters.BaudRate)
  assert.equal(usart.modules.GPIO.kind, 'resource')
  const adc = readProfile('ADC')
  assert.deepEqual(adc.moduleOrder, ['MODE', 'Parameter', 'GPIO', 'NVIC', 'DMA'])
  assert.ok(adc.modules.MODE.parameters.IN4)
  assert.ok(adc.modules.Parameter.groups.ADCSettings.parameters.Resolution)
  assert.ok(adc.modules.Parameter.groups.WatchDog.parameters.EnableWatchDog)
  assert.equal(adc.modules.DMA.kind, 'resource')
})

test('exposes ADC regular watchdog parameters and status', () => {
  const enabled = call({
    action: 'parameters', instance: 'ADC1',
    selections: {
      IN4: true, EnableWatchDog: true, WatchdogMode: 'all_regular_channels',
      HighThreshold: 3000, LowThreshold: 100, InterruptMode: 'enable'
    }
  })
  assert.equal(enabled.status, 'ok')
  const { parameters } = enabled.data
  assert.equal(parameters.EnableWatchDog.type, 'boolean')
  assert.deepEqual(parameters.WatchdogMode.options.map(({ value }) => value),
    ['single_regular_channel', 'all_regular_channels'])
  assert.equal(parameters.HighThreshold.max, 4095)
  assert.equal(parameters.LowThreshold.templateInitial, 0)
  assert.equal(parameters.InterruptMode.templateInitial, 'disable')

  const disabled = call({ action: 'parameters', instance: 'ADC1', selections: { EnableWatchDog: false } })
  assert.equal(disabled.status, 'ok')
  assert.equal(disabled.data.parameters.WatchdogMode.status, 'not_applicable')
  assert.equal(disabled.data.parameters.HighThreshold.status, 'not_applicable')
})

test('exports the ADC1 regular single-channel slice per package', () => {
  const channelFields = (device) => Object.keys(call({ action: 'resolve', device, instance: 'ADC1' }).data.parameters)
    .filter((field) => /^IN\d+$/.test(field))
  assert.deepEqual(channelFields('PY32F072C1BT7-E'), Array.from({ length: 10 }, (_, index) => 'IN' + index))
  assert.deepEqual(channelFields('PY32F072C1BU7-E'), Array.from({ length: 10 }, (_, index) => 'IN' + index))
  assert.deepEqual(channelFields('PY32F072K3BU7-E'), Array.from({ length: 10 }, (_, index) => 'IN' + index))
  assert.deepEqual(channelFields('PY32F072R1BT7-E'), Array.from({ length: 16 }, (_, index) => 'IN' + index))

  const adc = call({ action: 'resolve', device: 'PY32F072C1BT7-E', instance: 'ADC1' }).data
  assert.equal(adc.ipType, 'ADC')
  assert.equal(adc.profile, '1.0')
  assert.equal(adc.parameters.IN4.type, 'boolean')
  assert.deepEqual(adc.parameters.IN4.signals, ['IN4'])
  assert.equal(adc.parameters.RegularSamplingTime1.options.length, 8)
  assert.equal(adc.parameters.VrefBuffer.options.length, 4)
  assert.equal(adc.parameters.IN10, undefined)
  assert.equal(call({ action: 'parameters', device: 'PY32F072K3BU7-E', instance: 'ADC1', selections: { IN15: true } }).status, 'invalid_value')
})

test('resolves ADC channel pins and rejects multi-channel selections', () => {
  const request = { action: 'pins', device: 'PY32F072C1BT7-E', instance: 'ADC1', selections: { IN4: true } }
  const result = call(request)
  assert.equal(result.status, 'ok')
  assert.deepEqual(Object.keys(result.data.candidates), ['IN4'])
  assert.ok(result.data.candidates.IN4.some(({ pad, number, value }) =>
    pad === 'PA4' && number === 14 && value === 'GPIO_ANALOG_ADC'))

  const missing = call({ ...request, selections: {} })
  assert.equal(missing.status, 'missing_input')
  assert.deepEqual(missing.missing, ['Channel'])
  const multiple = call({ ...request, selections: { IN4: true, IN5: true } })
  assert.equal(multiple.status, 'invalid_value')
  assert.deepEqual(multiple.value, ['IN4', 'IN5'])
})

test('resolves ADC clock, vector and guide resources', () => {
  const result = call({
    action: 'resolve', device: 'PY32F072R1BT7-E', instance: 'ADC1',
    selections: { IN4: true, RegularSamplingTime1: 'cycles285' }, clock: { measured: { pclkHz: 8000000, adcDiv: 4 } }
  })
  assert.equal(result.status, 'ok')
  const { resources } = result.data
  assert.deepEqual(resources.rcc.data.clockPath, ['SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'ADC_DIV', 'ADC_CLK'])
  assert.equal(resources.rcc.data.divider, 'ADC_CLK_DIV')
  assert.equal(resources.rcc.data.frequencyHz, 2000000)
  assert.deepEqual(resources.rcc.data.inputs, { pclkHz: 8000000, adcDiv: 4 })
  assert.equal(resources.nvic.data[0].name, 'ADC_COMP_IRQn')
  assert.deepEqual(Object.keys(resources.dma), ['RX'])
  assert.equal(resources.dma.RX.data[0].hal, 'DMA_CHANNEL_MAP_ADC1')
  assert.equal(resources.dma.RX.data[0].transfer, 'p2m')
  assert.equal(resources.guide.data.path, 'ips/ADC/README.md')
  assert.equal(result.data.hints.length, 2)
  assert.match(result.data.hints[0].text, /多通道/)
  const doc = fs.readFileSync(path.join(packPath, resources.guide.data.path), 'utf8')
  assert.match(doc, /HAL_ADCEx_Calibration_Start/)
  assert.match(doc, /ADC_CLK/)

  const missing = call({
    action: 'resolve', device: 'PY32F072R1BT7-E', instance: 'ADC1',
    selections: { IN4: true }, clock: { measured: { pclkHz: 8000000 } }
  })
  assert.equal(missing.status, 'ok')
  assert.equal(missing.data.resources.rcc.status, 'missing_input')
  assert.deepEqual(missing.data.resources.rcc.missing, ['adcDiv'])
  assert.equal(missing.data.resources.rcc.data.frequencyHz, undefined)

  const invalid = call({
    action: 'resolve', device: 'PY32F072R1BT7-E', instance: 'ADC1',
    selections: { IN4: true }, clock: { measured: { pclkHz: 8000000, adcDiv: 3 } }
  })
  assert.equal(invalid.status, 'ok')
  assert.equal(invalid.data.resources.rcc.status, 'invalid_value')
  assert.equal(invalid.data.resources.rcc.field, 'clock.measured.adcDiv')
})

test('derives TIM clock from APB divider and reports missing or invalid input', () => {
  const base = { action: 'rcc', instance: 'TIM2', includeFrequency: true, clock: { measured: { pclkHz: 8000000 } } }
  const missing = call(base)
  assert.equal(missing.status, 'missing_input')
  assert.deepEqual(missing.missing, ['ppre'])
  assert.deepEqual(missing.data.clockPath, ['SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'TIM_DIV', 'TIM_PCLK_CLK', 'TIM2_CLK'])
  assert.equal(missing.data.frequencyHz, undefined)

  const doubled = call({ ...base, clock: { measured: { pclkHz: 8000000, ppre: 2 } } })
  assert.equal(doubled.status, 'ok')
  assert.equal(doubled.data.frequencyHz, 16000000)
  assert.deepEqual(doubled.data.inputs, { pclkHz: 8000000, ppre: 2 })

  assert.equal(call({ ...base, clock: { measured: { pclkHz: 8000000, ppre: 1 } } }).data.frequencyHz, 8000000)
  const invalid = call({ ...base, clock: { measured: { pclkHz: 8000000, ppre: 3 } } })
  assert.equal(invalid.status, 'invalid_value')
  assert.equal(invalid.field, 'clock.measured.ppre')

  const pathOnly = call({ action: 'rcc', instance: 'TIM2' })
  assert.equal(pathOnly.status, 'ok')
  assert.equal(pathOnly.data.frequencyHz, undefined)
  assert.deepEqual(pathOnly.data.clockPath, ['SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'TIM_DIV', 'TIM_PCLK_CLK', 'TIM2_CLK'])

  const resolved = call({ action: 'resolve', instance: 'TIM2', clock: { measured: { pclkHz: 8000000 } } })
  assert.equal(resolved.status, 'ok')
  assert.equal(resolved.data.resources.rcc.status, 'missing_input')
  assert.deepEqual(resolved.data.resources.rcc.missing, ['ppre'])
})

test('exports SPI1/2 master parameters in module groups', () => {
  const spi = JSON.parse(fs.readFileSync(path.join(packPath, 'ips', 'SPI', 'parameters.json'), 'utf8')).profiles['1.0']
  assert.deepEqual(spi.moduleOrder, ['MODE', 'Parameter', 'GPIO', 'NVIC', 'DMA'])
  assert.ok(spi.modules.MODE.parameters.Mode)
  assert.ok(spi.modules.MODE.parameters.NSSMode)
  assert.ok(spi.modules.Parameter.groups.BasicParameters.parameters.DataSize)
  assert.ok(spi.modules.Parameter.groups.ClockParameters.parameters.BaudRatePrescaler)
  assert.equal(spi.modules.Parameter.groups.AdvancedParameters.parameters.CRCCalculation, undefined)
  assert.equal(spi.modules.DMA.kind, 'resource')
  assert.equal(spi.hints.length, 2)
})

test('returns compact per-pad functions', () => {
  const pin = call({ action: 'pin', pad: 'pa9' })
  assert.equal(pin.status, 'ok')
  assert.equal(pin.data.pad, 'PA9')
  assert.equal(pin.data.number, 42)
  const tx = pin.data.functions.find(({ signal }) => signal === 'USART1_TX')
  assert.deepEqual(tx, { signal: 'USART1_TX', af: 1, value: 'GPIO_AF1_USART1' })
  assert.ok(pin.data.functions.some(({ signal, af }) => signal === 'TIM1_CH2' && af === 2))
  assert.equal(Object.hasOwn(tx, 'port'), false)
  assert.equal(call({ action: 'pin', pad: 'PZ99' }).status, 'not_covered')
})

test('lists all instance signals and marks only requested empty signals', () => {
  const all = call({ action: 'pins', instance: 'TIM1' })
  assert.equal(all.status, 'ok')
  assert.ok(Object.keys(all.data.candidates).includes('CH1'))
  assert.ok(Object.keys(all.data.candidates).includes('BKIN'))
  const partial = call({ action: 'pins', instance: 'TIM1', signals: ['CH1', 'CH4N'] })
  assert.equal(partial.status, 'ok')
  assert.deepEqual(partial.data.emptySignals, ['CH4N'])
  const basic = call({ action: 'pins', instance: 'TIM6' })
  assert.equal(basic.status, 'ok')
  assert.deepEqual(basic.data.candidates, {})
})

test('returns evidence refs for selected acceptance facts', () => {
  const pins = call({ action: 'pins', instance: 'USART1', signals: ['TX', 'RX'] })
  assert.equal(pins.status, 'ok')
  const tx = pins.data.candidates.TX.find(({ pad, af }) => pad === 'PA9' && af === 1)
  const rx = pins.data.candidates.RX.find(({ pad, af }) => pad === 'PA10' && af === 1)
  assert.ok(tx.evidence_refs.some(({ chunk_id }) => chunk_id === '99e82b8fa2b7002f'))
  assert.ok(rx.evidence_refs.some(({ sdk_path }) => sdk_path?.endsWith('py32f072e_hal_gpio_ex.h')))
  const other = pins.data.candidates.TX.find(({ pad }) => pad === 'PC4')
  assert.equal(other.evidence_status, undefined)
  assert.equal(Object.hasOwn(tx, 'port'), false)
  assert.equal(Object.hasOwn(tx, 'pin'), false)
  const adc = call({ action: 'rcc', instance: 'ADC1', includeFrequency: true, clock: { measured: { pclkHz: 8000000, adcDiv: 4 } } })
  assert.ok(adc.data.evidence_refs.divider.some(({ chunk_id }) => chunk_id === 'c750a5b1fedef332'))
  assert.ok(adc.data.evidence_refs.gate.some(({ sdk_path }) => sdk_path?.endsWith('py32f072e_hal_rcc.h')))
  assert.deepEqual(adc.data.evidence_status, { gate: 'mapped', divider: 'mapped' })
  assert.deepEqual(call({ action: 'rcc', instance: 'USART2' }).data.evidence_status, { gate: 'missing' })
  const tim = call({ action: 'rcc', instance: 'TIM2', includeFrequency: true, clock: { measured: { pclkHz: 8000000, ppre: 2 } } })
  assert.ok(tim.data.evidence_refs.multiplier.some(({ sdk_path }) => sdk_path?.endsWith('py32f072e_hal_timebase_tim_template.c')))
  const resolved = call({
    action: 'resolve', instance: 'USART1',
    selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' }
  })
  assert.ok(resolved.data.evaluation.pins.data.candidates.RX.some(({ pad, af, evidence_status }) =>
    pad === 'PA10' && af === 1 && evidence_status === 'mapped'))
  const resourceTx = resolved.data.resources.pins.USART1_TX
  const resourceRx = resolved.data.resources.pins.USART1_RX
  assert.ok(resourceTx.some(({ pad, af, evidence_status }) => pad === 'PA9' && af === 1 && evidence_status === 'mapped'))
  assert.ok(resourceTx.some(({ pad, evidence_status }) => pad === 'PC4' && evidence_status === undefined))
  assert.ok(resourceRx.some(({ pad, af, evidence_status }) => pad === 'PA10' && af === 1 && evidence_status === 'mapped'))
})

test('reports a missing divider locator independently of a mapped gate', () => {
  const fixture = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mcu-rcc-evidence-'))
  try {
    fs.cpSync(packPath, fixture, { recursive: true })
    const evidencePath = path.join(fixture, 'evidence-map.json')
    const evidence = JSON.parse(fs.readFileSync(evidencePath, 'utf8'))
    delete evidence.facts['rcc:ADC1:divider']
    fs.writeFileSync(evidencePath, JSON.stringify(evidence))
    const result = query(fixture, { ...target, action: 'rcc', instance: 'ADC1', clock: { measured: { pclkHz: 8000000, adcDiv: 4 } } })
    assert.equal(result.data.frequencyHz, 2000000)
    assert.deepEqual(result.data.evidence_status, { gate: 'mapped', divider: 'missing' })
    assert.ok(result.data.evidence_refs.gate.length > 0)
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true })
  }
})

test('resolves SPI1 pins, clock, vector and guide', () => {
  const request = {
    action: 'resolve', device: 'PY32F072C1BT7-E', instance: 'SPI1',
    selections: { Mode: 'MASTER:2LINES', NSSMode: 'disable' }, clock: { measured: { pclkHz: 8000000 } }
  }
  const result = call(request)
  assert.equal(result.status, 'ok')
  const { parameters, resources } = result.data
  assert.deepEqual(parameters.Mode.options.map(({ value }) => value),
    ['disable', 'MASTER:2LINES', 'MASTER:1LINE', 'MASTER:2LINESRXONLY', 'MASTER:2LINESTXONLY'])
  assert.equal(parameters.NSSMode.options.length, 3)
  assert.match(parameters.NSSMode.description, /软件 NSS/)
  assert.equal(parameters.BaudRatePrescaler.options.length, 8)
  const pins = call({ ...request, action: 'pins' })
  assert.deepEqual(Object.keys(pins.data.candidates).sort(), ['MISO', 'MOSI', 'SCK'])
  assert.ok(pins.data.candidates.SCK.some(({ pad, number, af }) => pad === 'PA5' && number === 15 && af === 0))
  assert.ok(resources.pins.SPI1_SCK.some(({ pad, number, af }) => pad === 'PA5' && number === 15 && af === 0))
  assert.equal(resources.nvic.data[0].name, 'SPI1_IRQn')
  assert.deepEqual(resources.rcc.data.clockPath, ['SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'SPI1_CLK'])
  assert.equal(resources.guide.data.path, 'ips/SPI/README.md')
  assert.equal(call({ ...request, action: 'guide' }).status, 'ok')

  const nss = call({ ...request, action: 'pins', selections: { Mode: 'MASTER:2LINES', NSSMode: 'HardOutput' } })
  assert.ok(nss.data.candidates.NSS.some(({ pad, number }) => pad === 'PA4' && number === 14))
  assert.equal(call({ action: 'rcc', instance: 'SPI2' }).data.enableRegister, 'APBENR1')
  assert.deepEqual(call({ action: 'rcc', instance: 'SPI2' }).data.clockPath, ['SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'SPI2_CLK'])
})

test('exports I2C1/2 basic parameters and applies instance removals', () => {
  const i2c = JSON.parse(fs.readFileSync(path.join(packPath, 'ips', 'I2C', 'parameters.json'), 'utf8')).profiles['1.0']
  assert.deepEqual(i2c.moduleOrder, ['MODE', 'Parameter', 'GPIO', 'NVIC', 'DMA'])
  assert.ok(i2c.modules.MODE.parameters.Mode)
  assert.ok(i2c.modules.Parameter.groups.I2CSettings.parameters.ClockSpeed)
  assert.ok(i2c.modules.Parameter.groups.Addressing.parameters.OwnAddress1)
  assert.equal(i2c.hints.length, 2)
  const params = call({ action: 'parameters', device: 'PY32F072C1BT7-E', instance: 'I2C1' }).data.parameters
  assert.equal(params.Mode.options.length, 2)
  assert.equal(params.DataHoldTimeSel, undefined)
  assert.equal(params.OwnAddress2Masks, undefined)
  assert.match(params.OwnAddress1.description, /本机地址/)
  assert.deepEqual(params.I2CSpeedMode.options.map(({ value }) => value), ['StandardMode', 'FastMode'])
})

test('resolves I2C1 pins, clock, vector and guide', () => {
  const request = {
    action: 'resolve', device: 'PY32F072C1BT7-E', instance: 'I2C1',
    selections: { Mode: 'I2C', I2CSpeedMode: 'StandardMode', ClockSpeed: 100000 }, clock: { measured: { pclkHz: 8000000 } }
  }
  const result = call(request)
  assert.equal(result.status, 'ok')
  const { parameters, resources } = result.data
  assert.equal(parameters.I2CSpeedMode.templateInitial, 'StandardMode')
  assert.equal(parameters.ClockSpeed.max, 400000)
  const pins = call({ ...request, action: 'pins' })
  assert.deepEqual(Object.keys(pins.data.candidates).sort(), ['SCL', 'SDA'])
  assert.ok(pins.data.candidates.SCL.some(({ pad, number, af }) => pad === 'PA9' && number === 30 && af === 6))
  assert.ok(resources.pins.I2C1_SDA.some(({ pad, number, af }) => pad === 'PA10' && number === 31 && af === 6))
  assert.equal(resources.nvic.data[0].name, 'I2C1_IRQn')
  assert.deepEqual(resources.rcc.data.clockPath, ['SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'I2C1_CLK'])
  assert.equal(resources.guide.data.path, 'ips/I2C/README.md')
  assert.equal(call({ ...request, action: 'guide' }).status, 'ok')
  assert.equal(result.data.hints.length, 2)

  assert.equal(call({ action: 'rcc', instance: 'I2C2' }).data.enableRegister, 'APBENR1')
  assert.deepEqual(call({ action: 'rcc', instance: 'I2C2' }).data.clockPath, ['SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'I2C2_CLK'])
})

test('exports split TIM profiles by timer type and instance width', () => {
  const tim = JSON.parse(fs.readFileSync(path.join(packPath, 'ips', 'TIM', 'parameters.json'), 'utf8'))
  assert.deepEqual(Object.keys(tim.profiles), [
    '1.0/advanced_tim1_8', '1.0/general_tim2_3', '1.0/basic_tim6_7',
    '1.0/general_tim14', '1.0/general_tim15', '1.0/general_tim16_17'
  ])
  const readProfile = (version) => JSON.parse(fs.readFileSync(
    path.join(packPath, 'ips', 'TIM', tim.profiles[version].path), 'utf8'))
  const fields = (version) => Object.keys(readProfile(version).modules.Parameter.groups.CounterSettings.parameters)
  assert.ok(fields('1.0/advanced_tim1_8').includes('RepetitionCounter'))
  assert.ok(!fields('1.0/basic_tim6_7').includes('RepetitionCounter'))
  assert.ok(!fields('1.0/general_tim14').includes('RepetitionCounter'))
  const params = (instance) => call({ action: 'parameters', device: 'PY32F072C1BT7-E', instance }).data.parameters
  assert.equal(params('TIM1').CounterPeriod.max, 65535)
  assert.equal(params('TIM2').CounterPeriod.max, 4294967295)
  assert.equal(params('TIM3').CounterPeriod.max, 65535)
  assert.deepEqual(params('TIM6').CounterMode.options.map(({ value }) => value), ['up'])
  assert.ok(params('TIM6').RepetitionCounter === undefined)
  assert.ok(params('TIM1').RepetitionCounter)
  assert.ok(params('TIM1').Channel1)
  assert.ok(params('TIM1').DeadTime !== undefined)
})

test('resolves TIM1 timebase clock, vectors and guide', () => {
  const request = {
    action: 'resolve', device: 'PY32F072C1BT7-E', instance: 'TIM1',
    selections: {
      Prescaler: 0, CounterMode: 'up', CounterPeriod: 999,
      InternalClockDivision: 'div1', RepetitionCounter: 0, AutoReloadPreload: 'disable'
    }, clock: { measured: { pclkHz: 8000000 } }
  }
  const result = call(request)
  assert.equal(result.status, 'ok')
  const { resources } = result.data
  assert.deepEqual(resources.rcc.data.clockPath, ['SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'TIM_DIV', 'TIM_PCLK_CLK', 'TIM1_CLK'])
  assert.equal(resources.rcc.data.source, 'TIM_PCLK')
  assert.deepEqual(resources.nvic.data.map(({ name }) => name).sort(),
    ['TIM1_BRK_UP_TRG_COM_IRQn', 'TIM1_CC_IRQn'])
  assert.equal(resources.guide.data.path, 'ips/TIM/README.md')
  assert.equal(result.data.hints.length, 2)
  assert.equal(call({ action: 'rcc', instance: 'TIM6' }).data.enableRegister, 'APBENR1')
})

test('keeps the clock tree paths and frequency limits', () => {
  const clock = JSON.parse(fs.readFileSync(path.join(packPath, 'clock.json'), 'utf8'))
  const node = (id) => clock.nodes.find((candidate) => candidate.id === id)
  assert.equal(clock.format, 'mcu-clock-tree/1')
  assert.deepEqual(clock.consumerPaths.USART1, [
    'SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'USART1_CLK'
  ])
  assert.deepEqual(clock.consumerPaths.ADC, [
    'SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'ADC_DIV', 'ADC_CLK'
  ])
  assert.deepEqual(clock.consumerPaths.SPI1, [
    'SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'SPI1_CLK'
  ])
  assert.deepEqual(clock.consumerPaths.SPI2, [
    'SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'SPI2_CLK'
  ])
  assert.deepEqual(clock.consumerPaths.I2C1, [
    'SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'I2C1_CLK'
  ])
  assert.deepEqual(clock.consumerPaths.I2C2, [
    'SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'I2C2_CLK'
  ])
  assert.equal(node('SYSCLK_CLK').limits.maxHz, 72000000)
  assert.equal(node('HSE_SRC').limits.minHz, 4000000)
  assert.equal(node('HSE_SRC').limits.maxHz, 32000000)
  assert.equal(node('ADC_DIV').field, 'RCC_CR.ADC_DIV')
  assert.deepEqual(node('PLL_SRC_SEL').options.map(({ source }) => source), ['HSI_SRC', 'HSE_SRC'])
  assert.equal(node('PLL_MUL').limits.inputMinHz, 16000000)
  assert.deepEqual(node('ADC_DIV').options.map(({ factor }) => factor), [2, 4, 6, 8])
})

test('keeps missing per-ip resource files non-fatal and exposes coverage', () => {
  const temp = fs.realpathSync(os.tmpdir())
  const fixture = fs.mkdtempSync(path.join(temp, 'mcu-dd10-files-'))
  try {
    fs.cpSync(packPath, fixture, { recursive: true })
    fs.rmSync(path.join(fixture, 'devices', target.device, 'dma.json'))
    fs.rmSync(path.join(fixture, 'devices', target.device, 'nvic.json'))
    const result = query(fixture, { ...target, action: 'resolve', instance: 'USART1' })
    assert.equal(result.status, 'ok')
    assert.deepEqual(result.data.resources.dma, {})
    assert.equal(result.data.resources.nvic.status, 'not_covered')
    const coverage = call({ action: 'coverage' })
    assert.equal(coverage.status, 'ok')
    assert.equal(coverage.data.items[0].ipType, 'USART')
    assert.equal(coverage.data.items[1].ipType, 'ADC')
    assert.equal(coverage.data.items[1].status, 'partial')
    assert.equal(coverage.data.items[2].ipType, 'SPI')
    assert.equal(coverage.data.items[2].status, 'partial')
    assert.equal(coverage.data.items[3].ipType, 'I2C')
    assert.equal(coverage.data.items[3].status, 'partial')
    assert.equal(coverage.data.items[4].ipType, 'TIM')
    assert.equal(coverage.data.items[4].status, 'partial')
    assert.equal(coverage.data.items[4].ipType, 'TIM')
    assert.equal(coverage.data.items[4].status, 'partial')
  } finally {
    if (path.dirname(fixture) === temp && path.basename(fixture).startsWith('mcu-dd10-files-')) {
      fs.rmSync(fixture, { recursive: true, force: true })
    }
  }
})

test('verify passes when parameters, pins, RCC, coverage and build evidence match', () => {
  const result = call({
    action: 'verify',
    device: 'PY32F072C1BT7-E',
    package: 'LQFP48',
    instances: ['USART1'],
    selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' },
    selectedPins: { RX: { pad: 'PA10', af: 1 } },
    occupiedPins: [],
    clock: { measured: { pclkHz: 8000000 } },
    build: buildEvidence(),
  })
  assert.equal(result.status, 'ok')
  assert.deepEqual(result.data.missing, [])
  assert.deepEqual(result.data.gaps, [])
  assert.ok(result.data.checks.every(({ status }) => status === 'pass'))
})

test('verify is incomplete without build evidence', () => {
  const result = call({
    action: 'verify',
    device: 'PY32F072C1BT7-E',
    package: 'LQFP48',
    instances: ['USART1'],
    selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' },
    selectedPins: { RX: { pad: 'PA10', af: 1 } },
    occupiedPins: [],
    clock: { measured: { pclkHz: 8000000 } },
  })
  assert.equal(result.status, 'incomplete')
  assert.deepEqual(result.data.missing, ['build'])
  assert.equal(result.data.checks.find(({ id }) => id === 'build').status, 'incomplete')
})

test('verify requires build artifact and source manifest hashes', () => {
  const result = call({
    action: 'verify',
    device: 'PY32F072C1BT7-E',
    package: 'LQFP48',
    instances: ['USART1'],
    selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' },
    selectedPins: { RX: { pad: 'PA10', af: 1 } },
    occupiedPins: [],
    clock: { measured: { pclkHz: 8000000 } },
    build: { command: 'UV4', exitCode: 0, artifact: 'demo.axf' },
  })
  assert.equal(result.status, 'incomplete')
  const build = result.data.checks.find(({ id }) => id === 'build')
  assert.equal(build.status, 'incomplete')
  assert.deepEqual(build.missing, ['build.artifactSha256', 'build.sourceManifestSha256'])
})

test('verify reports pin conflicts', () => {
  const result = call({
    action: 'verify',
    device: 'PY32F072C1BT7-E',
    package: 'LQFP48',
    instances: ['USART1'],
    selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' },
    selectedPins: { RX: { pad: 'PA10', af: 1 } },
    occupiedPins: ['PA10'],
    clock: { measured: { pclkHz: 8000000 } },
    build: buildEvidence(),
  })
  assert.equal(result.status, 'conflict')
  assert.equal(result.data.checks.find(({ id }) => id === 'pins').status, 'conflict')
})

test('verify checks per-instance pins across instances', () => {
  const result = call({
    action: 'verify',
    device: 'PY32F072R1BT7-E',
    package: 'LQFP64',
    instances: ['USART1', 'USART3'],
    selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' },
    selectedPinsByInstance: {
      USART1: { RX: { pad: 'PB9', af: 9 } },
      USART3: { RX: { pad: 'PB9', af: 10 } },
    },
    occupiedPinsByInstance: { USART1: [], USART3: [] },
    clock: { measured: { pclkHz: 8000000 } },
    build: buildEvidence(),
  })
  assert.equal(result.status, 'conflict')
  assert.equal(result.data.checks.find(({ id }) => id === 'pins.cross-instance').status, 'conflict')
  assert.equal(result.data.checks.filter(({ id, instance }) => id === 'pins' && instance !== undefined).length, 2)
})

test('verify checks per-instance DMA channels across instances', () => {
  const result = call({
    action: 'verify',
    device: 'PY32F072R1BT7-E',
    package: 'LQFP64',
    instances: ['USART1', 'USART3'],
    selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' },
    selectedPinsByInstance: {
      USART1: { RX: { pad: 'PB9', af: 9 } },
      USART3: { RX: { pad: 'PB9', af: 10 } },
    },
    occupiedPinsByInstance: { USART1: [], USART3: [] },
    dmaByInstance: {
      USART1: { direction: 'RX', channel: 'DMA1_Channel1', occupiedChannels: [] },
      USART3: { direction: 'RX', channel: 'DMA1_Channel1', occupiedChannels: [] },
    },
    clock: { measured: { pclkHz: 8000000 } },
    build: buildEvidence(),
  })
  assert.equal(result.status, 'conflict')
  assert.equal(result.data.checks.find(({ id }) => id === 'dma.cross-instance').status, 'conflict')
})

test('verify reports missing clock input', () => {
  const result = call({
    action: 'verify',
    device: 'PY32F072C1BT7-E',
    package: 'LQFP48',
    instances: ['USART1'],
    selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' },
    selectedPins: { RX: { pad: 'PA10', af: 1 } },
    occupiedPins: [],
    build: buildEvidence(),
  })
  assert.equal(result.status, 'missing_input')
  assert.deepEqual(result.data.missing, ['clock'])
  assert.equal(result.data.checks.find(({ id }) => id === 'rcc').status, 'missing_input')
})

test('verify reports coverage gaps without pretending they passed', () => {
  const result = call({
    action: 'verify',
    device: 'PY32F072C1BT7-E',
    package: 'LQFP48',
    instances: ['ADC1'],
    selections: { IN4: true, RegularSamplingTime1: 'cycles285' },
    clock: { measured: { pclkHz: 8000000, adcDiv: 4 } },
    build: buildEvidence(),
  })
  assert.equal(result.status, 'incomplete')
  assert.equal(result.data.checks.find(({ id }) => id === 'coverage').status, 'gap')
  assert.ok(result.data.gaps.length > 0)
})
