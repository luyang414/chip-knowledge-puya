const assert = require('node:assert/strict')

function exportPins(source, target) {
  const pins = source.pins.map(({ name, num, port, pin, af }) => ({
    pad: name,
    number: num,
    ...(port && { port, pin }),
    ...(af && {
      functions: af.map(({ name: signal, value, share_group: shareGroup, des: description, evidence, ...rest }) => {
        assert.deepEqual(rest, {}, 'Unsupported pin function fields for ' + signal)
        const afNumber = /^GPIO_AF(\d+)_/.exec(value)
        return {
          signal, value,
          ...(afNumber && { af: Number(afNumber[1]) }),
          ...(shareGroup && { shareGroup }),
          ...(description && { description })
        }
      })
    })
  }))
  assert.deepEqual(pins.map(({ number }) => number).sort((a, b) => a - b),
    Array.from({ length: target.pinCount }, (_, index) => index + 1))
  return { package: target.name, pins }
}

function deviceFiles({ info, series, pins, nvic, dma, instances }) {
  const device = info.name
  const base = 'devices/' + device + '/'
  return {
    [base + 'info.json']: {
      device, series, vendor: info.manufacturerShortName, package: info.packageName, core: info.frameWork,
      flash: info.flashSize, ram: info.ramSize, io: info.io, maxFrequency: info.maxFreq,
      supportedLibraries: info.firmware.split(',').map(value => value.trim())
    },
    [base + 'pins.json']: pins,
    [base + 'nvic.json']: nvic,
    [base + 'dma.json']: dma,
    [base + 'ips.json']: { instances }
  }
}

function exportDma(source, names, vectors) {
  const channels = source.dma_channels.filter(({ value }) => value !== 'Disable').map(({ value }) => {
    const irq = source.dma_channel_it_maps[value]
    assert.ok(vectors[irq]?.instances.includes(value), 'Missing DMA IRQ association for ' + value)
    return { name: value, irq }
  })
  const requests = Object.fromEntries(names.map((name) => {
    const rows = Object.entries(source.dma_channel_maps[name]).map(([request, row]) => {
      assert.equal(request, row.dma_request.value)
      const direction = { p2m: 'RX', m2p: 'TX' }[row.direction.value]
      assert.ok(direction, 'Unsupported DMA direction for ' + request)
      return {
        request, direction, transfer: row.direction.value, hal: row.map_hal, ll: row.map_ll,
        handleField: row.field,
        channels: channels.map(({ name: channel }) => channel)
      }
    })
    return [name, rows]
  }))
  return { channels, requests }
}

module.exports = { exportPins, exportDma, deviceFiles }
