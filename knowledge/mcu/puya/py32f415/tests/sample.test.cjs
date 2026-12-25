const assert = require('node:assert/strict')
const path = require('node:path')
const { test } = require('node:test')
const { query } = require('../../../../../tools/query/query.cjs')
const { skill } = require('../module.json')

const packPath = path.join(__dirname, '..', 'data')
const target = { device: 'PY32F415C1BTH', package: 'LQFP48', packageVersion: skill.version }
const call = (request) => query(packPath, { ...target, ...request })
const clockValues = {
  HSI_SRC: 24000000, HSI_DIV: 'div1', PLL_SRC_SEL: 'HSI', PLL_MUL: 2,
  SYSCLK_SEL: 'PLL', AHB_DIV: 'div1', APB1_DIV: 'div1', APB2_DIV: 'div1'
}

test('binds the registered part and package', () => {
  const info = call({ action: 'info' })
  assert.equal(info.status, 'ok')
  assert.equal(info.data.package, 'LQFP48')
  assert.equal(info.data.series, 'PY32F415')
  const list = call({ action: 'instances' })
  for (const instance of ['UART1', 'UART2', 'UART3', 'I2C1', 'SPI1', 'SPI2', 'TIM1', 'TIM2', 'TIM8', 'ADC1', 'COMP1', 'OPA4', 'LPTIM', 'CRC']) {
    assert.ok(list.data[instance], instance)
  }
  assert.equal(call({ action: 'info', device: 'PY32F415C1BTH', package: 'QFN32' }).status, 'binding_mismatch')
  assert.equal(call({ action: 'info', packageVersion: '0.0.0' }).status, 'binding_mismatch')
  assert.equal(call({ action: 'info', device: 'PY32F415X1BTH' }).status, 'not_covered')
})

test('returns pin routes and checks selected pins against occupancy', () => {
  const pin = call({ action: 'pin', pad: 'PB13' })
  assert.equal(pin.data.number, 1)
  assert.ok(pin.data.functions.some((entry) => entry.signal === 'UART1_TX' && entry.af === 12))
  assert.equal(call({ action: 'pin', pad: 'PZ99' }).status, 'not_covered')
  const candidates = call({ action: 'pins', instance: 'UART1', signals: ['TX', 'RX'] })
  assert.equal(candidates.status, 'ok')
  assert.ok(candidates.data.candidates.TX.some(({ pad, af }) => pad === 'PB13' && af === 12))
  assert.ok(candidates.data.candidates.RX.some(({ pad, af }) => pad === 'PB11' && af === 14))
  const selected = { TX: { pad: 'PB13', af: 12 } }
  assert.equal(call({ action: 'pins', instance: 'UART1', signals: ['TX'],
    selectedPins: selected, occupiedPins: [] }).data.selectionStatus, 'matches_project_inputs')
  assert.equal(call({ action: 'pins', instance: 'UART1', signals: ['TX'],
    selectedPins: selected, occupiedPins: ['PB13'] }).status, 'conflict')
})

test('cross-checks NVIC numbers and DMA requests', () => {
  const uart = call({ action: 'nvic', instance: 'UART1' })
  assert.equal(uart.data[0].name, 'UART1_IRQn')
  assert.equal(uart.data[0].number, 38)
  const dma = call({ action: 'nvic', channel: 'DMA_Channel1' })
  assert.equal(dma.data[0].number, 12)
  const request = call({ action: 'dma', instance: 'UART1', direction: 'TX' })
  assert.equal(request.status, 'ok')
  assert.equal(request.data[0].request, 'UART1_TX')
  assert.ok(request.data[0].channels.some(({ name }) => name === 'DMA_Channel1'))
  assert.equal(call({ action: 'dma', instance: 'UART1', direction: 'TX', channel: 'DMA_Channel1' }).status, 'missing_input')
  assert.equal(call({ action: 'dma', instance: 'UART1', direction: 'TX', channel: 'DMA_Channel1', occupiedChannels: [] }).status, 'ok')
})

test('resolves RCC gates and frequencies', () => {
  const gate = call({ action: 'rcc', instance: 'TIM2', includeFrequency: false })
  assert.equal(gate.status, 'ok')
  assert.equal(gate.data.enableRegister, 'APBENR1')
  assert.equal(gate.data.enableBit, 'TIM2EN')
  assert.equal(Object.hasOwn(gate.data, 'frequencyHz'), false)
  const timer = call({ action: 'rcc', instance: 'TIM2', clock: { values: clockValues } })
  assert.equal(timer.status, 'ok')
  assert.equal(timer.data.frequencyHz, 48000000)
  assert.ok(timer.data.activePath.includes('TIM2_CLK'))
  const adc = call({ action: 'rcc', instance: 'ADC1',
    clock: { values: { ...clockValues, ADC_MODE_SEL: 'ASYNC', ADC_SEL: 'SYSCLK', ADC_DIV: 'div4' } } })
  assert.equal(adc.status, 'ok')
  assert.equal(adc.data.frequencyHz, 12000000)
  const missing = call({ action: 'rcc', instance: 'TIM2',
    clock: { values: { HSI_SRC: 24000000, HSI_DIV: 'div1', SYSCLK_SEL: 'HSISYS', AHB_DIV: 'div1' } } })
  assert.equal(missing.status, 'missing_input')
  assert.ok(missing.missing.includes('APB1_DIV'))
})

test('reports peripheral coverage and a read-only verify', () => {
  const coverage = call({ action: 'coverage' })
  assert.equal(coverage.status, 'ok')
  assert.equal(coverage.data.items.length, 15)
  assert.ok(coverage.data.gaps.length > 0)
  const uart = call({ action: 'parameters', instance: 'UART1' })
  assert.equal(uart.status, 'ok')
  assert.ok(uart.data.parameters.Mode.options.some(({ value }) => value === 'TX_RX'))
  assert.equal(call({ action: 'parameters', instance: 'UART1', selections: { Mode: 'nope' } }).status, 'unsupported')
  const verified = call({
    action: 'verify', instances: ['UART1'], selections: { Mode: 'TX_RX' },
    selectedPins: { TX: { pad: 'PB13', af: 12 }, RX: { pad: 'PB11', af: 14 } }, occupiedPins: [],
    clock: { values: clockValues },
    build: {
      command: 'UV4 -b demo.uvprojx', exitCode: 0, artifact: 'build/demo.axf',
      artifactSha256: 'sha256:' + 'a'.repeat(64), sourceManifestSha256: 'sha256:' + 'b'.repeat(64)
    }
  })
  assert.equal(verified.status, 'incomplete')
  assert.equal(verified.data.checks.find(({ id }) => id === 'pins').status, 'pass')
  assert.equal(verified.data.checks.find(({ id }) => id === 'build').status, 'pass')
  assert.ok(verified.data.gaps.some((gap) => gap.startsWith('UART1')))
})
