'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const { resolveNode, validateClockTree } = require('../../../../../tools/clock-resolve.cjs')

const clock = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'clock.json'), 'utf8'))
const hz = (values, id) => resolveNode(clock, values, id)

test('keeps a complete mcu-clock-tree/1 fixture with valid references', () => {
  assert.equal(clock.format, 'mcu-clock-tree/1')
  assert.equal(clock.series, 'PY32F415')
  assert.deepEqual(validateClockTree(clock), [])

  const ids = new Set(clock.nodes.map(({ id }) => id))
  assert.equal(ids.size, clock.nodes.length)
  for (const id of ['HSI_SRC', 'HSE_SRC', 'LSI_SRC', 'HSI10M_SRC']) {
    assert.equal(clock.nodes.find((node) => node.id === id).kind, 'source')
  }
  assert.ok(ids.has('PLL_SRC_SEL') && ids.has('PLL_MUL'))
  assert.ok(ids.has('SYSCLK_SEL') && ids.has('SYSCLK_CLK'))
  assert.ok(ids.has('HCLK_CLK') && ids.has('PCLK1_CLK') && ids.has('PCLK2_CLK'))
  assert.ok(ids.has('APB1_TIM_DIV') && ids.has('APB1_TIM_CLK'))
  assert.ok(ids.has('ADC_SEL') && ids.has('ADC_DIV') && ids.has('ADC_CLK'))
  for (const instance of ['UART1', 'I2C1', 'SPI1', 'TIM1', 'TIM2', 'ADC1', 'COMP1', 'LPTIM', 'IWDG']) {
    assert.ok(clock.consumerPaths[instance], instance)
  }
  const timer = clock.nodes.find(({ id }) => id === 'APB1_TIM_DIV')
  assert.equal(timer.control, 'APB1_DIV')
  assert.equal(timer.mode, 'doubleUnlessDiv1')
})

test('resolves bus, timer and ADC frequencies from project values', () => {
  const base = { HSI_SRC: 24000000, HSI_DIV: 'div1', AHB_DIV: 'div1', APB1_DIV: 'div1', APB2_DIV: 'div1' }
  assert.equal(hz({ ...base, SYSCLK_SEL: 'HSISYS' }, 'PCLK1_CLK').hz, 24000000)
  assert.equal(hz({ ...base, SYSCLK_SEL: 'HSISYS' }, 'TIM2_CLK').hz, 24000000)
  assert.equal(hz({ ...base, PLL_SRC_SEL: 'HSI', PLL_MUL: 2, SYSCLK_SEL: 'PLL' }, 'TIM2_CLK').hz, 48000000)
  assert.equal(hz({ ...base, SYSCLK_SEL: 'HSISYS', APB1_DIV: 'div2' }, 'APB1_TIM_CLK').hz, 24000000)
  assert.equal(hz({
    ...base, PLL_SRC_SEL: 'HSI', PLL_MUL: 2, SYSCLK_SEL: 'PLL',
    ADC_MODE_SEL: 'ASYNC', ADC_SEL: 'SYSCLK', ADC_DIV: 'div4'
  }, 'ADC1_CLK').hz, 12000000)
  assert.equal(hz({
    ...base, SYSCLK_SEL: 'HSISYS', ADC_MODE_SEL: 'SYNC', ADC_PCLK_DIV: 'div2'
  }, 'ADC1_CLK').hz, 12000000)
})

test('reports missing inputs and limit violations', () => {
  const missing = hz({ HSI_SRC: 24000000, HSI_DIV: 'div1', SYSCLK_SEL: 'HSISYS', AHB_DIV: 'div1' }, 'TIM2_CLK')
  assert.equal(missing.known, false)
  assert.ok(missing.issues.includes('missing_value:APB1_DIV'))
  const over = hz({ HSI_SRC: 48000000, PLL_SRC_SEL: 'HSI', PLL_MUL: 16, SYSCLK_SEL: 'PLL', AHB_DIV: 'div1' }, 'SYSCLK_CLK')
  assert.equal(over.valid, false)
  assert.ok(over.issues.some((issue) => issue.startsWith('above_max_hz')))
})

test('keeps APB1 and APB2 consumers on their own bus', () => {
  const values = {
    HSI_SRC: 24000000, HSI_DIV: 'div1', SYSCLK_SEL: 'HSISYS',
    AHB_DIV: 'div1', APB1_DIV: 'div2', APB2_DIV: 'div1'
  }
  assert.equal(hz(values, 'UART1_CLK').hz, 12000000)
  assert.equal(hz(values, 'UART3_CLK').hz, 24000000)
  assert.equal(hz(values, 'SPI2_CLK').hz, 12000000)
  assert.equal(hz(values, 'SPI1_CLK').hz, 24000000)
})

test('rejects ADC and system clocks above the documented limits', () => {
  const base = {
    HSI_SRC: 48000000, HSI_DIV: 'div1', PLL_SRC_SEL: 'HSI', PLL_MUL: 2,
    SYSCLK_SEL: 'PLL', AHB_DIV: 'div1', APB1_DIV: 'div1', APB2_DIV: 'div1'
  }
  assert.equal(hz(base, 'SYSCLK_CLK').hz, 96000000)
  assert.equal(hz(base, 'SYSCLK_CLK').valid, true)
  const adc = hz({ ...base, ADC_MODE_SEL: 'ASYNC', ADC_SEL: 'SYSCLK', ADC_DIV: 'div1' }, 'ADC1_CLK')
  assert.equal(adc.hz, 96000000)
  assert.equal(adc.valid, false)
  assert.ok(adc.issues.some((issue) => issue.startsWith('above_max_hz:ADC_CLK')))
  const boost = hz({ ...base, PLL_MUL: 3 }, 'SYSCLK_CLK')
  assert.equal(boost.hz, 144000000)
  assert.equal(boost.valid, false)

  const low = hz({
    HSI_SRC: 24000000, HSI_DIV: 'div1', SYSCLK_SEL: 'HSISYS', AHB_DIV: 'div1', APB2_DIV: 'div1',
    ADC_MODE_SEL: 'ASYNC', ADC_SEL: 'SYSCLK', ADC_DIV: 'div4'
  }, 'ADC1_CLK')
  assert.equal(low.hz, 6000000)
  assert.equal(low.valid, false)
  assert.ok(low.issues.some((issue) => issue.startsWith('below_min_hz:ADC_CLK')))

  const fast = {
    HSI_SRC: 8000000, HSI_DIV: 'div1', PLL_SRC_SEL: 'HSI', PLL_MUL: 16,
    SYSCLK_SEL: 'PLL', AHB_DIV: 'div1', APB1_DIV: 'div1', APB2_DIV: 'div1'
  }
  assert.equal(hz(fast, 'SYSCLK_CLK').valid, false)
  for (const [values, id] of [
    [{ ...fast, ADC_MODE_SEL: 'ASYNC', ADC_SEL: 'SYSCLK', ADC_DIV: 'div4' }, 'ADC1_CLK'],
    [{ ...fast, MCO1_SEL: 'SYSCLK', MCO1_DIV: 'div4' }, 'MCO1_CLK'],
    [{ ...fast, MCO2_SEL: 'SYSCLK', MCO2_DIV: 'div4' }, 'MCO2_CLK']
  ]) {
    const result = hz(values, id)
    assert.equal(result.hz, 32000000, id)
    assert.equal(result.valid, false, id)
    assert.ok(result.issues.includes('above_max_hz:SYSCLK_CLK'), id)
  }
})
