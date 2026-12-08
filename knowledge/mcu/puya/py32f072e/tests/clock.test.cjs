'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const {
  resolveClock,
  resolveNode,
  validateClockTree,
  validateClockValues,
  activePath
} = require('../../../../../tools/clock-resolve.cjs')

const packPath = path.join(__dirname, '..', 'data')
const fixturePath = path.join(__dirname, 'fixtures')
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

const clock = readJson(path.join(packPath, 'clock.json'))
const config = (name) => readJson(path.join(fixturePath, `clock-values.${name}.json`))
const main = config('main')
const usbRm = config('usb-rm')
const usbSdk = config('usb-sdk')

const hz = (values, id) => resolveNode(clock, values, id)

test('keeps a complete mcu-clock-tree/1 fixture with valid references', () => {
  assert.equal(clock.format, 'mcu-clock-tree/1')
  assert.equal(clock.series, 'PY32F072E')
  assert.deepEqual(validateClockTree(clock), [])

  const ids = new Set(clock.nodes.map(({ id }) => id))
  assert.equal(ids.size, clock.nodes.length)
  for (const id of ['HSI_SRC', 'HSE_SRC', 'LSI_SRC', 'LSE_SRC', 'HSI10M_SRC']) {
    assert.equal(clock.nodes.find((node) => node.id === id).kind, 'source')
  }
  assert.ok(clock.nodes.filter(({ kind }) => kind === 'mux').length >= 10)
  assert.ok(ids.has('PLL_SRC_SEL') && ids.has('PLL_MUL'))
  assert.ok(ids.has('SYSCLK_SEL') && ids.has('SYSCLK_CLK'))
  assert.ok(ids.has('HCLK_CLK') && ids.has('PCLK_CLK'))
  assert.ok(ids.has('TIM_DIV') && ids.has('TIM_PCLK_CLK'))
  assert.ok(ids.has('ADC_DIV') && ids.has('ADC_CLK'))
  assert.ok(ids.has('USART1_CLK') && ids.has('SPI1_CLK') && ids.has('I2C1_CLK'))

  const ahb = clock.nodes.find(({ id }) => id === 'AHB_DIV')
  assert.equal(ahb.options.find(({ value }) => value === 'div4').bit, 9)
  const tim = clock.nodes.find(({ id }) => id === 'TIM_DIV')
  assert.equal(tim.control, 'APB_DIV')
  assert.equal(tim.mode, 'doubleUnlessDiv1')
})

test('resolves the F072E 6 MHz / ADC 3 MHz configuration from clock.values', () => {
  assert.deepEqual(validateClockValues(clock, main), [])
  const results = resolveClock(clock, main.values)
  assert.equal(results.SYSCLK_CLK.hz, 24000000)
  assert.equal(results.HCLK_CLK.hz, 6000000)
  assert.equal(results.PCLK_CLK.hz, 6000000)
  assert.equal(results.TIM_PCLK_CLK.hz, 6000000)
  assert.equal(results.USART1_CLK.hz, 6000000)
  assert.equal(results.ADC_CLK.hz, 3000000)
  for (const id of ['SYSCLK_CLK', 'HCLK_CLK', 'PCLK_CLK', 'TIM_PCLK_CLK', 'USART1_CLK', 'ADC_CLK']) {
    assert.equal(results[id].known, true, id)
    assert.equal(results[id].valid, true, id)
    assert.deepEqual(results[id].issues, [], id)
  }
  assert.deepEqual(clock.consumerPaths.USART1, [
    'SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'USART1_CLK'
  ])
  assert.deepEqual(clock.consumerPaths.TIM2, [
    'SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB_DIV', 'PCLK_CLK', 'TIM_DIV', 'TIM_PCLK_CLK', 'TIM2_CLK'
  ])
})

test('keeps USB variants explicit instead of treating 48 MHz as a plain pass', () => {
  assert.deepEqual(validateClockValues(clock, usbRm), [])
  assert.deepEqual(validateClockValues(clock, usbSdk), [])
  const rm = hz(usbRm.values, 'USB_CLK')
  assert.equal(rm.hz, 48000000)
  assert.equal(rm.known, true)
  assert.equal(rm.valid, true)
  assert.equal(rm.sourceConflict, undefined)

  const sdk = hz(usbSdk.values, 'USB_CLK')
  assert.equal(sdk.hz, 48000000)
  assert.equal(sdk.known, true)
  assert.equal(sdk.valid, null)
  assert.equal(sdk.sourceConflict, 'usb-sdk')
  assert.ok(sdk.issues.includes('source_conflict:usb-sdk'))

  const usb = clock.nodes.find(({ id }) => id === 'USB_CLK')
  assert.deepEqual(usb.constraints.variants.map(({ id, status }) => [id, status]), [
    ['usb-rm', 'confirmed'],
    ['usb-sdk', 'source-conflict']
  ])
  assert.equal(usb.limits.requiredHz, 48000000)
})

test('reports missing, invalid, and out-of-range inputs without defaults', () => {
  const missing = resolveClock(clock, { HSI_SRC: 24000000, SYSCLK_SEL: 'HSISYS' })
  assert.equal(missing.SYSCLK_CLK.hz, 24000000)
  assert.equal(missing.HCLK_CLK.known, false)
  assert.equal(missing.HCLK_CLK.hz, null)
  assert.match(missing.HCLK_CLK.issues.join(','), /missing_value:AHB_DIV/)

  const invalid = resolveClock(clock, { ...main.values, AHB_DIV: 'div3' })
  assert.equal(invalid.HCLK_CLK.known, false)
  assert.equal(invalid.HCLK_CLK.valid, false)
  assert.match(invalid.HCLK_CLK.issues.join(','), /invalid_value:AHB_DIV/)

  const hseOver = resolveClock(clock, { HSE_SRC: 33000000, SYSCLK_SEL: 'HSE', AHB_DIV: 'div1', APB_DIV: 'div1' })
  assert.equal(hseOver.SYSCLK_CLK.hz, 33000000)
  assert.equal(hseOver.HSE_SRC.valid, false)
  assert.match(hseOver.HSE_SRC.issues.join(','), /above_max_hz:HSE_SRC/)

  const pllLow = resolveClock(clock, { HSI_SRC: 8000000, PLL_SRC_SEL: 'HSI', PLL_MUL: 'PLLMUL3' })
  assert.equal(pllLow.PLL_MUL.hz, 24000000)
  assert.equal(pllLow.PLL_MUL.valid, false)
  assert.match(pllLow.PLL_MUL.issues.join(','), /input_below_min_hz:PLL_MUL/)
})

test('propagates upstream invalid state through mux, dividers and outputs', () => {
  const results = resolveClock(clock, {
    HSE_SRC: 40000000,
    SYSCLK_SEL: 'HSE',
    AHB_DIV: 'div4',
    APB_DIV: 'div1'
  })
  assert.equal(results.SYSCLK_CLK.hz, 40000000)
  assert.equal(results.HCLK_CLK.hz, 10000000)
  assert.equal(results.USART1_CLK.hz, 10000000)
  for (const id of ['HSE_SRC', 'SYSCLK_CLK', 'HCLK_CLK', 'PCLK_CLK', 'USART1_CLK']) {
    assert.equal(results[id].valid, false, id)
  }
  assert.match(results.USART1_CLK.issues.join(','), /above_max_hz:HSE_SRC/)
  assert.match(results.USART1_CLK.issues.join(','), /upstream_invalid:/)
})

test('does not return activePath when an external source value is missing', () => {
  const results = resolveClock(clock, { SYSCLK_SEL: 'HSE', AHB_DIV: 'div4', APB_DIV: 'div1' })
  assert.equal(results.USART1_CLK.known, false)
  assert.equal(activePath(clock, { SYSCLK_SEL: 'HSE', AHB_DIV: 'div4', APB_DIV: 'div1' }, 'USART1_CLK'), null)
})

test('validates clock.values keys and option values', () => {
  const issues = validateClockValues(clock, {
    format: 'mcu-clock-config/1',
    values: { UNKNOWN: 1, SYSCLK_SEL: 'NOT_A_SOURCE', HSI_SRC: 123 }
  })
  assert.ok(issues.includes('unknown_node:UNKNOWN'))
  assert.ok(issues.includes('invalid_value:SYSCLK_SEL'))
  assert.ok(issues.includes('invalid_value:HSI_SRC'))
})

test('keeps F403 APB1=/1 and APB2=/4 timer branches separate', () => {
  const f403 = readJson(path.join(fixturePath, 'f403-clock.json'))
  assert.equal(f403.format, 'mcu-clock-tree/1')
  assert.deepEqual(validateClockTree(f403), [])

  const values = {
    HSI_SRC: 8000000,
    PLL_SRC_SEL: 'HSI8M',
    PLL_MUL: 'PLLMUL9',
    SYSCLK_SEL: 'PLL',
    AHB_DIV: 'div1',
    APB1_DIV: 'div1',
    APB2_DIV: 'div4'
  }
  const results = resolveClock(f403, values)
  assert.equal(results.PCLK1_CLK.hz, 72000000)
  assert.equal(results.PCLK2_CLK.hz, 18000000)
  assert.equal(results.APB1_TIM_CLK.hz, 72000000)
  assert.equal(results.APB2_TIM_CLK.hz, 36000000)
  assert.deepEqual(f403.consumerPaths.APB1_TIM, [
    'SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB1_DIV', 'PCLK1_CLK', 'APB1_TIM_DIV', 'APB1_TIM_CLK'
  ])
  assert.deepEqual(f403.consumerPaths.APB2_TIM, [
    'SYSCLK_SEL', 'SYSCLK_CLK', 'AHB_DIV', 'HCLK_CLK', 'APB2_DIV', 'PCLK2_CLK', 'APB2_TIM_DIV', 'APB2_TIM_CLK'
  ])
})
