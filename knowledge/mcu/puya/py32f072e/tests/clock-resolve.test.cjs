'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const {
  resolveClock,
  resolveNode,
  validateClockTree,
  validateClockValues,
  activePath
} = require('../../../../../tools/clock-resolve.cjs')

const baseClock = {
  format: 'mcu-clock-tree/1',
  series: 'ACME_X1',
  vendor: 'Acme',
  nodes: [
    { id: 'XTAL_SRC', kind: 'source', label: 'XTAL', fixedHz: 12000000 },
    { id: 'RC_SRC', kind: 'source', label: 'RC', fixedHz: 8000000 },
    {
      id: 'CLK_SEL',
      kind: 'mux',
      label: 'CLK SEL',
      field: 'CFG.CLKSEL',
      options: [
        { value: 'XTAL', label: 'XTAL', source: 'XTAL_SRC', bit: 1 },
        { value: 'RC', label: 'RC', source: 'RC_SRC', bit: 0 }
      ]
    },
    {
      id: 'CORE_DIV',
      kind: 'divider',
      label: 'CORE DIV',
      field: 'CFG.COREDIV',
      inid: 'CLK_SEL',
      options: [
        { value: 'div1', label: '/1', factor: 1, bit: 0 },
        { value: 'div2', label: '/2', factor: 2, bit: 1 }
      ]
    },
    { id: 'CORE_CLK', kind: 'output', label: 'CORE', inid: 'CORE_DIV' },
    {
      id: 'UART_DIV',
      kind: 'divider',
      label: 'UART DIV',
      inid: 'CORE_CLK',
      options: [{ value: 'div2', label: '/2', factor: 2 }]
    },
    { id: 'UART_CLK', kind: 'output', label: 'UART', inid: 'UART_DIV' }
  ]
}

const baseValues = { CLK_SEL: 'XTAL', CORE_DIV: 'div2', UART_DIV: 'div2' }

test('resolves an arbitrary non-Puya vendor graph through the same standard', () => {
  assert.deepEqual(validateClockTree(baseClock), [])
  const results = resolveClock(baseClock, baseValues)
  assert.equal(results.CORE_CLK.hz, 6000000)
  assert.equal(results.UART_CLK.hz, 3000000)
  assert.equal(results.UART_CLK.known, true)
  assert.equal(results.UART_CLK.valid, true)
  assert.deepEqual(activePath(baseClock, baseValues, 'UART_CLK'), [
    'XTAL_SRC', 'CLK_SEL', 'CORE_DIV', 'CORE_CLK', 'UART_DIV', 'UART_CLK'
  ])
  assert.equal(activePath(baseClock, { CLK_SEL: 'XTAL' }, 'UART_CLK'), null)
})

test('keeps missing, invalid, and unknown-node states distinct', () => {
  const missing = resolveClock(baseClock, { CLK_SEL: 'XTAL' })
  assert.equal(missing.CORE_CLK.known, false)
  assert.equal(missing.CORE_CLK.valid, null)
  assert.match(missing.CORE_CLK.issues.join(','), /missing_value:CORE_DIV/)

  const invalid = resolveNode(baseClock, { CLK_SEL: 'XTAL', CORE_DIV: 'div3' }, 'CORE_CLK')
  assert.equal(invalid.known, false)
  assert.equal(invalid.valid, false)
  assert.match(invalid.issues.join(','), /invalid_value:CORE_DIV/)

  const unknown = resolveNode(baseClock, {}, 'NOT_THERE')
  assert.equal(unknown.known, false)
  assert.equal(unknown.valid, null)
  assert.match(unknown.issues.join(','), /missing_node:NOT_THERE/)
})

test('numeric divider factors work on another clock layout and reject ambiguous encodings', () => {
  const clock = structuredClone(baseClock)
  const node = clock.nodes.find(({ id }) => id === 'CORE_DIV')
  node.options.push({ value: 'fractional', factor: 1.5, bit: 2 })
  const values = { CLK_SEL: 'XTAL', CORE_DIV: 1.5, UART_DIV: 2 }
  const config = { format: 'mcu-clock-config/1', values }
  assert.deepEqual(validateClockValues(clock, config), [])
  assert.equal(resolveNode(clock, values, 'UART_CLK').hz, 4000000)
  node.options.push({ value: 'alternate', factor: 1.5, bit: 3 })
  assert.deepEqual(validateClockValues(clock, config), ['invalid_value:CORE_DIV'])
  assert.equal(resolveNode(clock, { ...values, CORE_DIV: 'alternate' }, 'UART_CLK').hz, 4000000)
})

test('reports cycles and malformed trees instead of silently resolving', () => {
  const cyclic = {
    format: 'mcu-clock-tree/1',
    nodes: [
      { id: 'A_CLK', kind: 'output', label: 'A', inid: 'B_CLK' },
      { id: 'B_CLK', kind: 'output', label: 'B', inid: 'A_CLK' }
    ]
  }
  assert.ok(validateClockTree(cyclic).some((issue) => issue.startsWith('cycle:')))
  const result = resolveNode(cyclic, {}, 'A_CLK')
  assert.equal(result.known, false)
  assert.equal(result.valid, false)
  assert.ok(result.issues.some((issue) => issue.startsWith('cycle:')))

  const malformed = {
    format: 'mcu-clock-tree/1',
    nodes: [
      { id: 'X_SRC', kind: 'source', label: 'X', fixedHz: 1000 },
      { id: 'Y_CLK', kind: 'output', label: 'Y', inid: 'MISSING_CLK' },
      { id: 'Z_DIV', kind: 'divider', label: 'Z', inid: 'X_SRC' }
    ]
  }
  const issues = validateClockTree(malformed)
  assert.ok(issues.includes('missing_ref:Y_CLK->MISSING_CLK'))
  assert.ok(issues.includes('no_factor:Z_DIV'))

  const wrongKind = {
    format: 'mcu-clock-tree/1',
    nodes: [
      { id: 'A_CLK', kind: 'divider', label: 'A' },
      { id: 'B_SEL', kind: 'mux', label: 'B' },
      { id: 'BAD_CLK', kind: 'gate', label: 'BAD' }
    ]
  }
  const wrongIssues = validateClockTree(wrongKind)
  assert.ok(wrongIssues.includes('kind_suffix:A_CLK'))
  assert.ok(wrongIssues.includes('mux_options:B_SEL'))
  assert.match(resolveNode(wrongKind, {}, 'BAD_CLK').issues.join(','), /unknown_kind:BAD_CLK/)

  const missingDividerInput = structuredClone(baseClock)
  delete missingDividerInput.nodes.find(({ id }) => id === 'CORE_DIV').inid
  assert.ok(validateClockTree(missingDividerInput).includes('missing_input:CORE_DIV'))

  const noControl = {
    format: 'mcu-clock-tree/1',
    nodes: [
      { id: 'X_SRC', kind: 'source', label: 'X', fixedHz: 1000 },
      { id: 'T_DIV', kind: 'divider', label: 'T', inid: 'X_SRC', mode: 'doubleUnlessDiv1' },
      { id: 'T_CLK', kind: 'output', label: 'T', inid: 'T_DIV' }
    ]
  }
  assert.ok(validateClockTree(noControl).includes('control_missing:T_DIV'))
})

test('checks min/max, input range and requiredHz limits', () => {
  const limited = {
    format: 'mcu-clock-tree/1',
    nodes: [
      { id: 'SRC_SRC', kind: 'source', label: 'SRC', fixedHz: 1000 },
      {
        id: 'LIMIT_CLK', kind: 'output', label: 'LIMIT', inid: 'SRC_SRC',
        limits: { minHz: 100, maxHz: 200, requiredHz: 150 }
      },
      {
        id: 'MUL_MUL', kind: 'multiplier', label: 'MUL', inid: 'SRC_SRC',
        limits: { inputMinHz: 2000, inputMaxHz: 3000, maxHz: 5000 },
        options: [{ value: 'x2', label: 'x2', factor: 2 }]
      }
    ]
  }
  const results = resolveClock(limited, { MUL_MUL: 'x2' })
  assert.equal(results.LIMIT_CLK.valid, false)
  assert.ok(results.LIMIT_CLK.issues.includes('above_max_hz:LIMIT_CLK'))
  assert.ok(results.LIMIT_CLK.issues.includes('required_hz:LIMIT_CLK'))
  assert.equal(results.MUL_MUL.valid, false)
  assert.ok(results.MUL_MUL.issues.includes('input_below_min_hz:MUL_MUL'))
})

test('matches constraints variants and reports source conflict or unknown data', () => {
  const constrained = {
    format: 'mcu-clock-tree/1',
    nodes: [
      {
        id: 'MODE_SRC', kind: 'source', label: 'MODE', field: 'CFG.MODE',
        options: [
          { value: 'a', label: 'A', hz: 48000000, bit: 0 },
          { value: 'b', label: 'B', hz: 48000000, bit: 1 },
          { value: 'c', label: 'C', hz: 48000000, bit: 2 }
        ]
      },
      {
        id: 'TARGET_CLK', kind: 'output', label: 'TARGET', inid: 'MODE_SRC',
        limits: { requiredHz: 48000000 },
        constraints: {
          variants: [
            { id: 'rm', requiredFields: { 'CFG.MODE': 0 }, status: 'confirmed' },
            { id: 'sdk', requiredFields: { 'CFG.MODE': 1 }, status: 'source-conflict' }
          ]
        }
      },
      {
        id: 'UNKNOWN_CLK', kind: 'output', label: 'UNKNOWN', inid: 'MODE_SRC',
        limits: { requiredHz: 48000000 },
        constraints: { variants: [{ id: 'x', requiredFields: { 'CFG.UNKNOWN': 1 }, status: 'confirmed' }] }
      }
    ]
  }
  const confirmed = resolveNode(constrained, { MODE_SRC: 'a' }, 'TARGET_CLK')
  assert.equal(confirmed.valid, true)
  assert.equal(confirmed.sourceConflict, undefined)

  const conflict = resolveNode(constrained, { MODE_SRC: 'b' }, 'TARGET_CLK')
  assert.equal(conflict.valid, null)
  assert.equal(conflict.sourceConflict, 'sdk')
  assert.ok(conflict.issues.includes('source_conflict:sdk'))

  const unmatched = resolveNode(constrained, { MODE_SRC: 'c' }, 'TARGET_CLK')
  assert.equal(unmatched.valid, null)
  assert.ok(unmatched.issues.includes('constraint_unmatched:TARGET_CLK'))

  const unknown = resolveNode(constrained, { MODE_SRC: 'a' }, 'UNKNOWN_CLK')
  assert.equal(unknown.valid, null)
  assert.ok(unknown.issues.includes('constraint_unknown:UNKNOWN_CLK'))
})

test('validates fixed-source values and divider factors', () => {
  const issues = validateClockValues(baseClock, {
    format: 'mcu-clock-config/1',
    values: { XTAL_SRC: 8000000, RC_SRC: 8000000, CORE_DIV: 'div2' }
  })
  assert.ok(issues.includes('fixed_source:XTAL_SRC'))

  const malformed = {
    format: 'mcu-clock-tree/1',
    nodes: [
      { id: 'X_SRC', kind: 'source', label: 'X', fixedHz: 1000 },
      { id: 'Y_DIV', kind: 'divider', label: 'Y', inid: 'X_SRC', options: [{ value: 'zero', label: '/0', factor: 0 }] }
    ]
  }
  assert.ok(validateClockTree(malformed).some((issue) => issue.startsWith('factor:Y_DIV')))
})

test('requires positive numeric fixed factors and at least one selectable factor', () => {
  const clock = structuredClone(baseClock)
  clock.nodes.push({
    id: 'PLL_MUL', kind: 'multiplier', label: 'PLL', inid: 'XTAL_SRC', fixedFactor: 1.5
  })
  assert.deepEqual(validateClockTree(clock), [])
  for (const value of ['1.5', 0, -1, Infinity]) {
    clock.nodes.at(-1).fixedFactor = value
    assert.ok(validateClockTree(clock).includes('fixed_factor:PLL_MUL'))
  }
  const core = clock.nodes.find(({ id }) => id === 'CORE_DIV')
  core.options = []
  assert.ok(validateClockTree(clock).includes('no_factor:CORE_DIV'))
})

test('checks downstream consumer edges, including mux inputs and shared bus terminals', () => {
  const clock = structuredClone(baseClock)
  const sharedPath = ['RC_SRC', 'CLK_SEL', 'CORE_DIV', 'CORE_CLK']
  clock.consumerPaths = { CRC: sharedPath, DMA: sharedPath }
  assert.deepEqual(validateClockTree(clock), [])

  clock.consumerPaths = {
    Empty: [],
    Missing: ['MISSING_SRC', 'CLK_SEL'],
    Skipped: ['RC_SRC', 'CORE_CLK'],
    Reversed: ['CORE_CLK', 'CORE_DIV']
  }
  assert.deepEqual(validateClockTree(clock), [
    'consumer_path:Empty',
    'consumer_node:Missing:MISSING_SRC',
    'consumer_edge:Skipped:RC_SRC->CORE_CLK',
    'consumer_edge:Reversed:CORE_CLK->CORE_DIV'
  ])
})
