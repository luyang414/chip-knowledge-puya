const assert = require('node:assert/strict')
const path = require('node:path')
const { test } = require('node:test')
const { query } = require('../../../../../tools/query/query.cjs')
const { skill } = require('../module.json')

const packPath = path.join(__dirname, '../data')

const target = { packageId: 'puya.py32f072e', packageVersion: skill.version, device: 'PY32F072R1BT7-E', package: 'LQFP64' }
const call = (request) => query(packPath, { ...target, ...request })

test('projects ADC regular signals onto the bound package', () => {
  const request = { action: 'peripheral_config', instance: 'ADC1' }
  const wide = call(request)
  const small = call({ ...request, device: 'PY32F072K3BU7-E', package: 'QFN32' })
  assert.equal(wide.status, 'ok')
  assert.equal(small.status, 'ok')
  assert.deepEqual(wide.data.modes.find(({ name }) => name === 'regular').signals.filter((name) => /^IN1[0-5]$/.test(name)),
    ['IN10', 'IN11', 'IN12', 'IN13', 'IN14', 'IN15'])
  assert.ok(small.data.modes.find(({ name }) => name === 'regular').signals.includes('IN0'))
  assert.ok(!small.data.modes.find(({ name }) => name === 'regular').signals.includes('IN10'))
  const calibration = wide.data.constraints.find(({ id }) => id === 'calibrate-before-conversion')
  assert.match(calibration.statement, /HAL_ADCEx_Calibration_Start/)
  assert.equal(calibration.evidence_status, 'mapped')
})

test('returns TIM14 CH1 and documents only the trial PWM values', () => {
  const result = call({ action: 'peripheral_config', instance: 'TIM14' })
  assert.equal(result.status, 'ok')
  assert.equal(result.data.instance, 'TIM14')
  assert.deepEqual(result.data.modes.find(({ name }) => name === 'pwm').signals, ['CH1'])
  assert.deepEqual(result.data.parameters.find(({ name }) => name === 'CounterMode').values, ['TIM_COUNTERMODE_UP'])
  assert.ok(result.data.coverage.some(({ status }) => status === 'not-covered'))
  assert.ok(Buffer.byteLength(JSON.stringify(result, null, 2), 'utf8') <= 10 * 1024)
  assert.equal(call({ action: 'peripheral_config', instance: 'TIM1' }).status, 'not_covered')
})

test('resolves the ADC regular trigger by name or SDK path and preserves its evidence', () => {
  const request = { action: 'peripheral_fields', instance: 'ADC1' }
  const field = call({ ...request, field: 'ExternalTrigConv' })
  assert.equal(field.status, 'ok')
  assert.deepEqual(call({ ...request, field: 'ADC_InitTypeDef.ExternalTrigConv' }), field)
  assert.equal(field.data.values.length, 8)
  assert.ok(field.data.values.includes('ADC_EXTERNALTRIGCONV_EXT_IT11'))
  assert.ok(!field.data.values.includes('ADC_EXTERNALTRIGCONV_T1_TRGO'))
  assert.deepEqual(field.data.validators, ['IS_ADC_EXTTRIG'])
  assert.ok(field.data.evidence_refs.some(({ sdk_path, line }) => sdk_path.endsWith('py32f072e_hal_adc_ex.h') && line === 351))
})

test('keeps PWM options scoped and reports a missing field projection as a coverage gap', () => {
  const request = { action: 'peripheral_fields', instance: 'TIM14' }
  const field = call({ ...request, field: 'TIM_OC_InitTypeDef.OCMode' })
  assert.equal(field.status, 'ok')
  assert.deepEqual(field.data.modes, ['pwm'])
  assert.deepEqual(field.data.values, ['TIM_OCMODE_PWM1', 'TIM_OCMODE_PWM2'])
  assert.deepEqual(call({ ...request, field: 'Prescaler' }).data.range, { min: 0, max: 65535 })
  assert.equal(call({ ...request, field: 'ClockDivision' }).status, 'not_covered')
  assert.equal(call(request).status, 'missing_input')
  assert.equal(call({ ...request, field: 'Prescaler', package: 'QFN32' }).status, 'binding_mismatch')
})

test('uses the same operating range for TIM14 Period in the summary and field detail', () => {
  const config = call({ action: 'peripheral_config', instance: 'TIM14' }).data
  const period = config.parameters.find(({ sdkPath }) => sdkPath === 'TIM_Base_InitTypeDef.Period')
  const detail = call({ action: 'peripheral_fields', instance: 'TIM14', field: 'Period' })
  assert.equal(detail.status, 'ok')
  assert.deepEqual(call({ action: 'peripheral_fields', instance: 'TIM14', field: period.sdkPath }), detail)
  assert.deepEqual(detail.data.range, { min: 1, max: 65535 })
  assert.deepEqual(detail.data.range, period.range)
  assert.deepEqual(detail.data.modes, ['pwm'])
  assert.ok(!Object.hasOwn(detail.data, 'rangeFromConfig'))
  assert.ok(detail.data.evidence_refs.some(({ chunk_id }) => chunk_id === 'd66da100eba3ad51'))
  const constraint = config.constraints.find(({ id }) => id === 'pwm-period-nonzero')
  assert.equal(constraint.severity, 'error')
  assert.equal(constraint.verified, true)
  assert.ok(constraint.evidence_refs.some(({ chunk_id }) => chunk_id === 'd66da100eba3ad51'))
})
