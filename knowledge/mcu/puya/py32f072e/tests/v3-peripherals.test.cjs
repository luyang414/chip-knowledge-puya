const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const { query } = require('../../../../../tools/query/query.cjs')
const { parts, skill } = require('../module.json')

const root = path.join(__dirname, '..', 'data')
const call = (device, action, fields = {}) =>
  query(root, { packageVersion: skill.version, device, action, ...fields })
const lqfp = 'PY32F072R1BT7-E'
const qfn32 = 'PY32F072K3BU7-E'

test('exposes the additional V3 peripherals and their guides on applicable parts', () => {
  const added = [
    'PVD', 'CTC', 'IWDG', 'WWDG', 'CAN1', 'USB', 'LPTIM', 'RTC', 'COMP1', 'COMP2',
    'COMP3', 'OPA1', 'OPA2', 'OPA3', 'DAC1', 'LCD', 'I2S1', 'I2S2', 'CRC', 'DIV'
  ]
  for (const { id } of parts) {
    const list = call(id, 'instances')
    const covered = call(id, 'coverage').data.items
    for (const instance of added) {
      if (id === qfn32 && instance === 'OPA3') {
        assert.equal(call(id, 'parameters', { instance }).status, 'not_covered')
        continue
      }
      assert.ok(list.data[instance], id + ': ' + instance)
      assert.ok(covered.some(({ ipType, parts }) => ipType === list.data[instance].ipType && parts.includes(id)))
      const parameters = call(id, 'parameters', { instance })
      assert.equal(parameters.status, 'ok', id + ': ' + instance)
      assert.ok(Object.keys(parameters.data.parameters).length > 0, instance)
      const guide = call(id, 'guide', { instance })
      assert.equal(guide.status, 'ok', id + ': ' + instance)
      assert.ok(fs.existsSync(path.join(root, guide.data.path)))
    }
  }
})

test('lists SDK middleware separately from USB hardware on every package', () => {
  for (const { id } of parts) {
    const { status, data } = call(id, 'coverage')
    assert.equal(status, 'ok')
    const { USB_DEVICE, FreeRTOS } = data.middleware
    assert.equal(USB_DEVICE.status, 'sdk_reference')
    assert.equal(USB_DEVICE.implementation, 'CherryUSB')
    assert.equal(USB_DEVICE.requiresInstance, 'USB')
    assert.ok(USB_DEVICE.examples.includes('USBD_Virtual_COM_Port'))
    assert.equal(FreeRTOS.status, 'sdk_reference')
    assert.equal(FreeRTOS.version, '10.5.1')
    assert.ok(FreeRTOS.examples.includes('FreeRTOS_Task'))
    const instances = call(id, 'instances').data
    assert.equal(instances.USB.ipType, 'USB')
    assert.equal(instances.USB_DEVICE, undefined)
    assert.equal(instances.FreeRTOS, undefined)
  }
})

test('opens an independent guide and parameter set for each middleware component', () => {
  for (const { id } of parts) {
    const { data: { middleware } } = call(id, 'coverage')
    for (const [instance, field] of [['USB_DEVICE', 'DeviceClass'], ['FreeRTOS', 'TickRateHz']]) {
      const guide = call(id, 'guide', { instance })
      assert.equal(guide.status, 'ok')
      assert.equal(guide.data.path, `middleware/${instance}/README.md`)
      assert.equal(middleware[instance].guide, `references/knowledge/${guide.data.path}`)
      assert.ok(fs.existsSync(path.join(root, guide.data.path)))

      const parameters = call(id, 'parameters', { instance })
      assert.equal(parameters.status, 'ok')
      assert.equal(parameters.data.parameters.Activated.type, 'boolean')
      assert.ok(parameters.data.parameters[field])
    }
    assert.equal(call(id, 'pins', { instance: 'USB_DEVICE' }).status, 'not_covered')
    assert.equal(call(id, 'parameters', { instance: '../FreeRTOS' }).status, 'not_covered')
  }
})

test('validates middleware selections without applying sample values to the project', () => {
  const parameters = (instance, selections) => call(lqfp, 'parameters', { instance, selections })
  const cdc = parameters('USB_DEVICE', { Activated: true, DeviceClass: 'CDC_ACM' })
  assert.equal(cdc.status, 'ok')
  assert.equal(cdc.data.parameters.Storage.status, 'not_applicable')
  assert.equal(parameters('USB_DEVICE', { Activated: false, DeviceClass: 'CDC_ACM' }).status, 'invalid_value')
  const msc = parameters('USB_DEVICE', { Activated: true, DeviceClass: 'MSC' })
  assert.deepEqual(msc.data.parameters.Storage.options.map(({ value }) => value), ['INTERNAL_FLASH', 'SPI_FLASH'])
  const rtos = parameters('FreeRTOS', { Activated: true, TickRateHz: 500 })
  assert.equal(rtos.status, 'ok')
  assert.equal(rtos.data.parameters.TickRateHz.unit, 'Hz')
  assert.equal(rtos.data.parameters.TickRateHz.referenceValue, 1000)
  assert.equal(parameters('FreeRTOS', { Activated: true, TickRateHz: 0 }).status, 'invalid_value')
})

test('keeps comparator input choices scoped to the instance and exposes shared IRQs', () => {
  const parameters = (instance) => call(lqfp, 'parameters', { instance }).data.parameters
  assert.notDeepEqual(parameters('COMP1').InputPlus.options, parameters('COMP3').InputPlus.options)
  assert.equal(parameters('COMP1').TimAndExtiOutSel, undefined)
  const hasOpa3 = ({ InputPlus }) => InputPlus.options.some(({ value }) => value === 'INP4_OPA3_OUT')
  assert.ok(hasOpa3(parameters('COMP3')))
  assert.equal(hasOpa3(call(qfn32, 'parameters', { instance: 'COMP3' }).data.parameters), false)
  assert.ok(call(lqfp, 'nvic', { instance: 'COMP3' }).data[0].instances.includes('ADC1'))
})

test('looks up new pin, clock and DMA resources from V3', () => {
  const pins = call(lqfp, 'pins', { instance: 'CAN1', selections: { Activated: true } })
  assert.ok(pins.data.candidates.TX.length > 0)
  assert.ok(pins.data.candidates.RX.length > 0)
  const disabled = call(lqfp, 'pins', { instance: 'CAN1', selections: { Activated: false } })
  assert.equal(disabled.status, 'ok')
  assert.deepEqual(disabled.data.candidates, {})
  assert.ok(call(lqfp, 'rcc', { instance: 'CAN1' }).data.clockPath.includes('CAN_CLK'))
  assert.equal(call(lqfp, 'dma', { instance: 'I2S1', direction: 'RX' }).status, 'ok')
  const { data: rtc } = call(lqfp, 'rcc', { instance: 'RTC', includeFrequency: false })
  assert.equal(rtc.enableRegister, 'BDCR')
  assert.equal(rtc.halEnable, '__HAL_RCC_RTC_ENABLE')
  assert.equal(rtc.evidence_status.gate, 'mapped')
})

test('enforces I2S clock output applicability and records unevaluated filter ranges', () => {
  const request = { instance: 'I2S1', selections: { Mode: 'SLAVE_TX', MCLKOutput: true } }
  assert.equal(call(lqfp, 'parameters', request).status, 'invalid_value')
  const master = (MCLKOutput) => call(lqfp, 'pins', {
    instance: 'I2S1', selections: { Mode: 'MASTER_TX', MCLKOutput }
  })
  assert.ok(master(true).data.candidates.MCK.length > 0)
  assert.equal(master(false).data.candidates.MCK, undefined)
  const filters = call(lqfp, 'parameters', { instance: 'CAN1' }).data
  assert.equal(filters.parameters.Filter0_FilterID, undefined)
  assert.ok(filters.hints.some(({ text }) => text.includes('Filter0_FilterID')))
})

test('keeps LCD segment choices scoped to the package', () => {
  const parameters = (device) => call(device, 'parameters', { instance: 'LCD' }).data.parameters
  assert.ok(parameters(lqfp).SEG39)
  assert.equal(parameters(qfn32).SEG39, undefined)
  assert.ok(parameters(qfn32).SEG0)
})
