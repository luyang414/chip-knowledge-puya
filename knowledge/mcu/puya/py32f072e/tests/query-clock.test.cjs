'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const { query } = require('../../../../../tools/query/query.cjs')

const packPath = path.join(__dirname, '..', 'data')
const version = JSON.parse(fs.readFileSync(path.join(packPath, 'manifest.json'), 'utf8')).version
const target = { device: 'PY32F072R1BT7-E', packageVersion: version }
const values = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'clock-values.main.json'), 'utf8')).values
const usbSdk = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'clock-values.usb-sdk.json'), 'utf8')).values
const call = (request) => query(packPath, { ...target, ...request })

test('rcc resolves PCLK/TIM/ADC from clock.values without separate formulas', () => {
  const usart = call({ action: 'rcc', instance: 'USART1', clock: { values } })
  assert.equal(usart.status, 'ok')
  assert.equal(usart.data.frequencySource, 'clock.values')
  assert.equal(usart.data.frequencyHz, 6000000)
  assert.deepEqual(usart.data.clockPath, [
    'SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'USART1_CLK'
  ])
  assert.deepEqual(usart.data.activePath, [
    'HSI_SRC', 'SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'USART1_CLK'
  ])

  const tim = call({ action: 'rcc', instance: 'TIM2', clock: { values } })
  assert.equal(tim.data.frequencyHz, 6000000)
  assert.equal(tim.data.frequencySource, 'clock.values')

  const adc = call({ action: 'rcc', instance: 'ADC1', clock: { values } })
  assert.equal(adc.data.frequencyHz, 3000000)
  assert.equal(adc.data.frequencySource, 'clock.values')
})

test('rcc reports missing clock values and preserves the structural path', () => {
  const missing = call({
    action: 'rcc', instance: 'USART1',
    clock: { values: { HSI_SRC: 24000000, SYSCLK_SEL: 'HSISYS' } }
  })
  assert.equal(missing.status, 'missing_input')
  assert.ok(missing.missing.includes('AHB_DIV'))
  assert.deepEqual(missing.data.clockPath, [
    'SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'USART1_CLK'
  ])
  assert.equal(Object.hasOwn(missing.data, 'activePath'), false)
  assert.equal(missing.data.frequencySource, 'unknown')
})

test('measured PCLK is a query receipt and exposes frequencyMismatch', () => {
  const mismatch = call({
    action: 'rcc', instance: 'USART1',
    clock: { values, measured: { pclkHz: 8000000 } }
  })
  assert.equal(mismatch.status, 'ok')
  assert.equal(mismatch.data.frequencySource, 'request')
  assert.equal(mismatch.data.frequencyHz, 8000000)
  assert.deepEqual(mismatch.data.frequencyMismatch, { derivedHz: 6000000, requestHz: 8000000 })

  const onlyMeasured = call({ action: 'rcc', instance: 'USART1', clock: { measured: { pclkHz: 8000000 } } })
  assert.equal(onlyMeasured.status, 'ok')
  assert.equal(onlyMeasured.data.frequencySource, 'request')
  assert.equal(onlyMeasured.data.frequencyHz, 8000000)
  assert.equal(onlyMeasured.data.valid, null)
})

test('resolve and verify expose per-instance RCC details', () => {
  const resolved = call({ action: 'resolve', instance: 'TIM2', clock: { values } })
  assert.equal(resolved.status, 'ok')
  assert.equal(resolved.data.resources.rcc.data.frequencyHz, 6000000)
  assert.equal(resolved.data.resources.rcc.data.frequencySource, 'clock.values')

  const verified = call({
    action: 'verify', package: 'LQFP64',
    instances: ['TIM2', 'ADC1'],
    selectionsByInstance: {
      TIM2: {
        Prescaler: 0, CounterMode: 'up', CounterPeriod: 999,
        InternalClockDivision: 'div1', AutoReloadPreload: 'disable'
      },
      ADC1: { IN4: true, RegularSamplingTime1: 'cycles285' }
    },
    clock: { values },
    build: { command: 'UV4 -b demo.uvprojx', exitCode: 0, artifact: 'build/demo.axf', artifactSha256: 'sha256:' + 'a'.repeat(64), sourceManifestSha256: 'sha256:' + 'b'.repeat(64) }
  })
  assert.equal(verified.status, 'incomplete')
  assert.equal(verified.data.resources.rcc.TIM2.frequencyHz, 6000000)
  assert.equal(verified.data.resources.rcc.TIM2.frequencySource, 'clock.values')
  assert.equal(verified.data.resources.rcc.ADC1.frequencyHz, 3000000)
  assert.deepEqual(verified.data.resources.rcc.ADC1.clockPath, [
    'SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'ADC_DIV', 'ADC_CLK'
  ])
})

test('verify reports missing clock values and keeps RCC detail per instance', () => {
  const verified = call({
    action: 'verify',
    instances: ['USART1'],
    selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' },
    selectedPins: { RX: { pad: 'PA10', af: 1 } },
    occupiedPins: [],
    clock: { values: { HSI_SRC: 24000000, SYSCLK_SEL: 'HSISYS' } },
    build: { command: 'UV4', exitCode: 0, artifact: 'demo.axf', artifactSha256: 'sha256:' + 'a'.repeat(64), sourceManifestSha256: 'sha256:' + 'b'.repeat(64) }
  })
  assert.equal(verified.status, 'missing_input')
  assert.equal(verified.data.resources.rcc.USART1.frequencySource, 'unknown')
  assert.ok(verified.data.missing.includes('AHB_DIV'))
})

test('accepts clock-only USB consumers and keeps source-conflict visible', () => {
  for (const instance of ['USB', 'USB1']) {
    const result = call({ action: 'rcc', instance, clock: { values: usbSdk } })
    assert.equal(result.status, 'ok')
    assert.equal(result.data.frequencyHz, 48000000)
    assert.equal(result.data.frequencySource, 'clock.values')
    assert.equal(result.data.valid, null)
    assert.equal(result.data.sourceConflict, 'usb-sdk')
  }

  const hsePll = call({
    action: 'rcc', instance: 'USB',
    clock: { values: { HSI_SRC: 16000000, HSE_SRC: 16000000, PLL_SRC_SEL: 'HSE', PLL_MUL: 'PLLMUL3' } }
  })
  assert.equal(hsePll.status, 'ok')
  assert.equal(hsePll.data.frequencyHz, 48000000)
  assert.equal(hsePll.data.valid, null)
  assert.equal(hsePll.data.sourceConflict, undefined)
  assert.ok(hsePll.data.issues.includes('constraint_unmatched:USB_CLK'))

  const withMeasured = call({
    action: 'rcc', instance: 'USB',
    clock: { values: usbSdk, measured: { pclkHz: 8000000 } }
  })
  assert.equal(withMeasured.status, 'ok')
  assert.equal(withMeasured.data.frequencyHz, 48000000)
  assert.equal(withMeasured.data.sourceConflict, 'usb-sdk')
  assert.equal(withMeasured.data.frequencySource, 'clock.values')

  const measuredOnly = call({ action: 'rcc', instance: 'USB', clock: { measured: { pclkHz: 8000000 } } })
  assert.equal(measuredOnly.status, 'missing_input')
  assert.notEqual(measuredOnly.data.frequencyHz, 8000000)
})

test('reports out-of-range upstream instead of a passing downstream clock', () => {
  const result = call({
    action: 'rcc', instance: 'USART1',
    clock: { values: { HSE_SRC: 40000000, SYSCLK_SEL: 'HSE', AHB_DIV: 'div4', APB_DIV: 'div1' } }
  })
  assert.equal(result.status, 'invalid_value')
  assert.equal(result.data.frequencyHz, 10000000)
  assert.equal(result.data.valid, false)
  assert.match(result.data.issues.join(','), /above_max_hz:HSE_SRC/)

  const missingSource = call({
    action: 'rcc', instance: 'USART1',
    clock: { values: { SYSCLK_SEL: 'HSE', AHB_DIV: 'div4', APB_DIV: 'div1' } }
  })
  assert.equal(missingSource.status, 'missing_input')
  assert.equal(Object.hasOwn(missingSource.data, 'activePath'), false)
})

test('verify reports an upstream-invalid RCC instead of pass', () => {
  const result = call({
    action: 'verify',
    package: 'LQFP64',
    instances: ['USART1'],
    selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' },
    selectedPins: { RX: { pad: 'PA10', af: 1 } },
    occupiedPins: [],
    clock: { values: { HSE_SRC: 40000000, SYSCLK_SEL: 'HSE', AHB_DIV: 'div4', APB_DIV: 'div1' } },
    build: { command: 'UV4', exitCode: 0, artifact: 'build/demo.axf', artifactSha256: 'sha256:' + 'a'.repeat(64), sourceManifestSha256: 'sha256:' + 'b'.repeat(64) }
  })
  assert.equal(result.status, 'invalid_value')
  assert.equal(result.data.checks.find(({ id }) => id === 'rcc').status, 'invalid_value')
  assert.equal(result.data.resources.rcc.USART1.valid, false)
  assert.equal(result.data.resources.rcc.USART1.frequencyHz, 10000000)

  const withMeasured = call({
    action: 'verify',
    package: 'LQFP64',
    instances: ['USART1'],
    selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' },
    selectedPins: { RX: { pad: 'PA10', af: 1 } },
    occupiedPins: [],
    clock: {
      values: { HSE_SRC: 40000000, SYSCLK_SEL: 'HSE', AHB_DIV: 'div4', APB_DIV: 'div1' },
      measured: { pclkHz: 8000000 }
    },
    build: { command: 'UV4', exitCode: 0, artifact: 'build/demo.axf', artifactSha256: 'sha256:' + 'a'.repeat(64), sourceManifestSha256: 'sha256:' + 'b'.repeat(64) }
  })
  assert.equal(withMeasured.status, 'invalid_value')
  assert.equal(withMeasured.data.checks.find(({ id }) => id === 'rcc').status, 'invalid_value')
  assert.equal(withMeasured.data.resources.rcc.USART1.valid, false)
  assert.equal(withMeasured.data.resources.rcc.USART1.frequencyHz, 8000000)
})

test('rejects nonexistent measured dividers and old flat clock fields', () => {  const badAdc = call({
    action: 'rcc', instance: 'ADC1',
    clock: { measured: { pclkHz: 8000000, adcDiv: 3 } }
  })
  assert.equal(badAdc.status, 'invalid_value')
  assert.equal(badAdc.field, 'clock.measured.adcDiv')

  const badTim = call({
    action: 'rcc', instance: 'TIM2',
    clock: { measured: { pclkHz: 8000000, ppre: 3 } }
  })
  assert.equal(badTim.status, 'invalid_value')
  assert.equal(badTim.field, 'clock.measured.ppre')

  const flat = call({ action: 'rcc', instance: 'USART1', pclkHz: 8000000 })
  assert.equal(flat.status, 'invalid_input')
  assert.equal(flat.field, 'pclkHz')
  const nestedFlat = call({ action: 'rcc', instance: 'USART1', clock: { pclkHz: 8000000 } })
  assert.equal(nestedFlat.status, 'invalid_input')
  assert.equal(nestedFlat.field, 'clock.pclkHz')
})

test('accepts measured PCLK for a mux-selected PCLK consumer', () => {
  const result = call({
    action: 'rcc', instance: 'LPTIM1',
    clock: {
      values: {
        HSI_SRC: 24000000,
        SYSCLK_SEL: 'HSISYS',
        AHB_DIV: 'div4',
        APB_DIV: 'div1',
        LPTIM_SEL: 'PCLK'
      },
      measured: { pclkHz: 8000000 }
    }
  })
  assert.equal(result.status, 'ok')
  assert.equal(result.data.frequencyHz, 8000000)
  assert.deepEqual(result.data.frequencyMismatch, { derivedHz: 6000000, requestHz: 8000000 })
})

test('rejects malformed clock.values and measured objects', () => {
  const malformedValues = call({
    action: 'verify', instances: ['USART1'],
    selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' },
    selectedPins: { RX: { pad: 'PA10', af: 1 } },
    occupiedPins: [],
    clock: { values: [], measured: { pclkHz: 8000000 } },
    build: { command: 'UV4', exitCode: 0, artifact: 'demo.axf', artifactSha256: 'sha256:' + 'a'.repeat(64), sourceManifestSha256: 'sha256:' + 'b'.repeat(64) }
  })
  assert.equal(malformedValues.status, 'invalid_input')
  assert.equal(malformedValues.data.checks.find(({ id }) => id === 'rcc').status, 'invalid_input')
  assert.equal(malformedValues.data.resources.rcc.USART1.status, undefined)

  const malformedMeasured = call({
    action: 'rcc', instance: 'USART1', clock: { values, measured: [] }
  })
  assert.equal(malformedMeasured.status, 'invalid_input')
  assert.equal(malformedMeasured.field, 'clock.measured')

  const malformedClock = call({ action: 'rcc', instance: 'USART1', clock: [] })
  assert.equal(malformedClock.status, 'invalid_input')
  assert.equal(malformedClock.field, 'clock')
})
