const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { parseArgs } = require('node:util')
const { exportPins, exportDma, deviceFiles } = require('../../../../../tools/lib/v3-resources.cjs')
const { additionalInstances } = require('./export-v3-peripherals.cjs')

const { series, parts, skill, vendor, subject } = require('../module.json')
const packages = Object.fromEntries(parts.map(({ id, package: name, pinCount }) => [id, { name, pinCount }]))
const generation = require('../data/project/profiles/' + series + '.json')

function startupVectors(sdkRoot, device) {
  assert.ok(sdkRoot, '--sdk-root is required to cross-check the NVIC order')
  const startup = generation.parts[device].startup['MDK-ARM'].source
  const source = fs.readFileSync(path.join(sdkRoot, startup), 'utf8')
  const handlers = [...source.matchAll(/DCD\s+(\w+)\s*;/g)].map((match) => match[1])
  const vectors = new Map()
  handlers.forEach((handler, index) => {
    const irq = /^(\w+)_IRQHandler$/.exec(handler)?.[1]
    if (irq !== undefined) vectors.set(irq + '_IRQn', index - 16)
  })
  return vectors
}

function buildDevice(templateRoot, device, target, startup, profiles) {
  const load = (...segments) => require(path.join(templateRoot, ...segments))
  const chip = (...segments) => load('v3', 'chip', series, device, ...segments)
  const ip = (...segments) => load('v3', 'ips', ...segments)

  const info = chip('info.cjs')
  assert.equal(info.name, device)
  assert.equal(info.packageName, target.name)

  const ui = chip('ui.cjs')
  const pins = exportPins(chip('pins.cjs'), target)
  const instances = additionalInstances(templateRoot, ui, profiles, target.name)

  const vectors = {}
  const conflicts = []
  for (const [name, row] of Object.entries(chip('nvic.cjs'))) {
    const dmaChannel = /^(DMA1_Channel\d+)_IRQn$/.exec(name)?.[1]
    const startupNumber = startup.get(name)
    assert.ok(startupNumber !== undefined, 'startup vector is missing for ' + name)
    if (startupNumber !== Object.keys(vectors).length) {
      conflicts.push({ name, templateNumber: Object.keys(vectors).length, startupNumber })
    }
    vectors[name] = {
      number: startupNumber,
      ...(row.label && { label: row.label }),
      instances: [...(row.ip_names ?? []),
        ...(dmaChannel ? [dmaChannel, dmaChannel.replace(/^DMA1_/, 'DMA_')] : [])]
    }
  }
  const startupNumbers = [...startup.values()]
  assert.equal(Math.max(...startupNumbers) + 1, startupNumbers.length,
    'startup vector numbers are not contiguous')

  const dmaUi = ip('DMA', 'ui', ui.System.DMA.version + '.cjs')
  const dmaNames = Object.keys(instances).filter(name => Object.hasOwn(dmaUi.dma_channel_maps, name))
  const dma = exportDma(dmaUi, dmaNames, vectors)
  // The F415 SDK has no LL DMA driver; do not expose LL remap symbols.
  for (const rows of Object.values(dma.requests)) for (const row of rows) delete row.ll

  return deviceFiles({ info, series, pins, nvic: { vectors, ...(conflicts.length > 0 && { sourceConflicts: conflicts }) }, dma, instances })
}

function buildManifest(info, profiles) {
  const coveredIpTypes = Object.keys(profiles)
  return {
    format: 'mcu-template-pack-sample/1',
    id: vendor + '.' + subject,
    version: skill.version,
    vendor: info.manufacturerShortName,
    series,
    devices: Object.keys(packages),
    coveredIpTypes,
    clock: 'clock.json',
    projectProfile: 'project/profile.json',
    projectProfiles: ['project/profiles/' + series + '.json'],
    coverage: 'coverage.json',
    ipGuides: Object.fromEntries(coveredIpTypes.map((name) => [name, 'ips/' + name + '/README.md'])),
    notice: 'NOTICE.md',
    codeReference: {
      sdkVersion: generation.sdk.version,
      api: 'HAL',
      device: parts[0].id,
      example: 'UART_HyperTerminal_IT'
    }
  }
}

function main() {
  const { positionals, values } = parseArgs({ options: { 'sdk-root': { type: 'string' } }, allowPositionals: true })
  const [source, target] = positionals
  const sdkRoot = values['sdk-root']
  assert.ok(positionals.length === 2 && sdkRoot, 'Usage: node scripts/export.cjs <template-root> <comparison-output> --sdk-root <sdk-root>')
  const templateRoot = fs.realpathSync(source)
  const info = require(path.join(templateRoot, 'v3', 'chip', series, parts[0].id, 'info.cjs'))
  const profiles = {}
  let devices
  global.$config = { ...(global.$config ?? {}), series }
  global.$root = { $name: 'TIM2' }
  try {
    devices = Object.entries(packages).map(([device, target]) =>
      buildDevice(templateRoot, device, target, startupVectors(sdkRoot, device), profiles))
  } finally {
    delete global.$config
    delete global.$root
  }
  const pack = {
    'manifest.json': buildManifest(info, profiles),
    ...Object.fromEntries(Object.entries(profiles).map(([name, catalog]) => ['ips/' + name + '/parameters.json', catalog])),
    ...Object.assign({}, ...devices)
  }
  const output = path.resolve(target)
  for (const [relativePath, data] of Object.entries(pack)) {
    const file = path.join(output, relativePath)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
  }
  console.log('Exported ' + Object.keys(pack).length + ' JSON files to ' + output)
}

if (require.main === module) main()

module.exports = { packages }
