'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { test } = require('node:test')

const root = process.env.MCU_CALC_TEST_PACK || path.join(__dirname, '..', 'data')
const execute = process.env.MCU_CALC_TEST_PACK
  ? require(path.resolve(root, '..', '..', 'query.cjs')).query
  : require('../../../../../tools/query/query.cjs').query
const manifest = require(path.join(root, 'manifest.json'))
const target = {
  packageId: manifest.id,
  packageVersion: manifest.version,
  device: 'PY32F072R1BT7-E',
  package: 'LQFP64'
}
const call = (request) => execute(root, { ...target, ...request })
const calculate = (instance, calculation, inputs) =>
  call({ action: 'calculate', instance, calculation, inputs })

test('RCC resolves numeric factors identically to native option IDs', () => {
  const inputs = { HSI_SRC: 24000000, PLL_SRC_SEL: 'HSI', SYSCLK_SEL: 'PLL' }
  const rcc = (values) => call({ action: 'rcc', instance: 'TIM3', includeFrequency: true, clock: { values } })
  const numeric = rcc({ ...inputs, PLL_MUL: 2, AHB_DIV: 1, APB_DIV: 1 })
  const native = rcc({ ...inputs, PLL_MUL: 'PLLMUL2', AHB_DIV: 'div1', APB_DIV: 'div1' })
  assert.equal(numeric.status, 'ok')
  assert.equal(numeric.data.frequencyHz, 48000000)
  assert.deepEqual(numeric, native)
  const invalid = rcc({ ...inputs, PLL_MUL: 9, AHB_DIV: 1, APB_DIV: 1 })
  assert.equal(invalid.status, 'invalid_value')
  assert.deepEqual(invalid.allowedValues.PLL_MUL, [2, 3])
})

test('TIM3 PWM computes register values and exact duty cycle endpoints', () => {
  for (const [dutyPercent, ccr] of [[0, 0], [50, 500], [100, 1000]]) {
    const result = calculate('TIM3', 'tim.pwm', {
      clockHz: 48000000, targetHz: 1000, counterHz: 1000000, dutyPercent
    })
    assert.equal(result.status, 'ok')
    assert.deepEqual(result.data.configuration, { psc: 47, arr: 999, ccr })
    assert.equal(result.data.actual.frequencyHz, 1000)
    assert.equal(result.data.actual.dutyPercent, dutyPercent)
    assert.equal(result.data.error.frequencyHz, 0)
    assert.ok(result.data.evidence_refs.length)
  }
  const existing = calculate('TIM3', 'tim.pwm', { clockHz: 48000000, psc: 47, arr: 999, ccr: 500 })
  assert.equal(existing.data.actual.dutyPercent, 50)
  assert.equal(calculate('TIM3', 'tim.pwm', {
    clockHz: 48000000, psc: 0, arr: 65535, dutyPercent: 100
  }).status, 'unattainable')
  assert.equal(calculate('TIM3', 'tim.pwm', {
    clockHz: 48000000, counterHz: 100000000, targetHz: 1000, dutyPercent: 50
  }).status, 'unattainable')
})

test('TIM1 decodes dead-time segment boundaries and rounds a minimum upward', () => {
  for (const [dtg, nanoseconds] of [[127, 127], [128, 128], [191, 254], [192, 256], [223, 504], [224, 512], [255, 1008]]) {
    const result = calculate('TIM1', 'tim.dead_time', { clockHz: 1000000000, ckd: 1, dtg })
    assert.equal(result.status, 'ok')
    assert.equal(result.data.actual.deadTimeNs, nanoseconds)
  }
  const result = calculate('TIM1', 'tim.dead_time', { clockHz: 48000000, ckd: 2, minDeadTimeNs: 5300 })
  assert.equal(result.status, 'ok')
  assert.equal(result.data.configuration.dtg, 128)
  assert.ok(result.data.actual.deadTimeNs >= 5300)
})

test('ADC returns the manual example and picks the shortest sufficient sample option', () => {
  const input = { clockHz: 16000000, resolutionBits: 12 }
  const exact = calculate('ADC1', 'adc.conversion_time', { ...input, sampleCycles: 3.5 })
  assert.equal(exact.status, 'ok')
  assert.equal(exact.data.actual.sampleTimeNs, 218.75)
  assert.equal(exact.data.actual.conversionTimeNs, 1000)
  const selected = calculate('ADC1', 'adc.conversion_time', { ...input, minSampleTimeNs: 300 })
  assert.equal(selected.data.configuration.samplingTime, 'ADC_SAMPLETIME_5CYCLES_5')
  assert.equal(calculate('ADC1', 'adc.conversion_time', { ...input, sampleCycles: 4 }).status, 'invalid_value')
})

test('calculation coverage and gaps are explicit', () => {
  const coverage = call({ action: 'coverage' })
  assert.ok(coverage.data.calculations.some(({ id, instance }) => id === 'tim.pwm' && instance === 'TIM3'))
  assert.deepEqual(calculate('TIM3', 'tim.pwm', { dutyPercent: 25 }).missing, ['clockHz'])
  assert.equal(calculate('TIM3', 'tim.dead_time', { clockHz: 48000000, dtg: 1 }).status, 'not_covered')
  assert.equal(calculate('TIM3', 'tim.pwm', { clockHz: 48000000, mode: 'center', targetHz: 1000 }).status, 'not_covered')
})
