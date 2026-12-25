import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadSeries } from '../build/series.mjs'
import { verifySource } from '../vendor-knowledge/sources.mjs'
import { validateSchema } from './schema-validate.mjs'
import { buildSdkBundle } from './sdk-contract.mjs'
import {
  HANDOFF_FORMAT,
  HANDOFF_SCHEMA_VERSION,
  OUTPUT_ROOT,
  chipFiles,
  chipPath,
  clockFile,
  derivePinDirection,
  evidenceFile,
  excludedSources,
  isSystemInstance,
  manifestFile,
  parsePackageName,
  readinessChecks,
  schemaFiles,
  seriesFile,
  sdkManifestPath,
} from './spec.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schemaDir = join(here, 'schemas')

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
export const jsonBytes = (value) => Buffer.from(JSON.stringify(value, null, 2) + '\n', 'utf8')
export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))
const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const sortedObject = (object) => Object.fromEntries(Object.entries(object).sort(([a], [b]) => compareText(a, b)))

export function loadSchema(file) {
  return readJson(join(schemaDir, file))
}

export function assertSchema(file, value, label) {
  const errors = validateSchema(loadSchema(file), value)
  assert.equal(errors.length, 0, `${label} schema 校验失败:\n` + errors.join('\n'))
}

export function loadSeriesContext(series, sourcesRoot) {
  const root = resolve(sourcesRoot)
  assert.ok(existsSync(root) && statSync(root).isDirectory(), 'sources-root 不是目录: ' + root)
  const { module, moduleRoot } = loadSeries(series)
  const dataDir = join(moduleRoot, 'data')
  const sources = readJson(join(moduleRoot, 'sources.json'))
  const profile = readJson(join(dataDir, 'project', 'profiles', `${module.series}.json`))
  const manifest = readJson(join(dataDir, 'manifest.json'))
  assert.equal(sources.series, module.series, 'sources.json 系列与 module.json 不一致')
  assert.equal(sources.vendor, module.vendor, 'sources.json 厂商与 module.json 不一致')
  assert.equal(profile.series, module.series, 'profile 系列与 module.json 不一致')
  assert.equal(String(profile.vendor).toLowerCase(), module.vendor.toLowerCase(), 'profile 厂商与 module.json 不一致')

  const verified = {}
  for (const source of sources.sources) verified[source.id] = verifySource(root, source, { retainFiles: false }).digest

  const sdkSource = sources.sources.find((source) => source.kind === 'sdk')
  assert.ok(sdkSource, 'sources.json 缺少 sdk 来源')
  assert.equal(profile.sdk?.version, sdkSource.version, 'profile.sdk.version 与 sources.json sdk 版本不一致')
  assert.match(verified[sdkSource.id], /^sha256-tree:[a-f0-9]{64}$/u, 'SDK 摘要格式无效')

  return { series, module, moduleRoot, dataDir, sources, profile, manifest, verified, sdkSource, sourcesRoot: root }
}

function readContextJson(ctx, relativePath, { optional = false, allowIncomplete = false, missingFacts } = {}) {
  const file = join(ctx.dataDir, relativePath)
  if (!existsSync(file)) {
    if (optional && allowIncomplete) {
      missingFacts?.push(relativePath.replaceAll('\\', '/'))
      return null
    }
    throw new Error('缺少数据文件: data/' + relativePath.replaceAll('\\', '/'))
  }
  return readJson(file)
}

function deviceFile(ctx, chip, file) {
  return readContextJson(ctx, join('devices', chip, file))
}

function coverageSummaryOf(coverage) {
  const byType = new Map()
  for (const item of coverage.items ?? []) {
    const row = byType.get(item.ipType) ?? { ipType: item.ipType, covered: 0, partial: 0, notCovered: 0 }
    if (item.status === 'covered') row.covered += 1
    else if (item.status === 'partial') row.partial += 1
    else row.notCovered += 1
    byType.set(item.ipType, row)
  }
  return [...byType.values()].sort((a, b) => compareText(a.ipType, b.ipType))
}

function buildSeries(ctx, aliases) {
  const profile = ctx.profile
  const toolchains = new Set()
  for (const part of Object.values(profile.parts)) {
    for (const key of Object.keys(part.startup ?? {})) toolchains.add(key)
    for (const key of Object.keys(part.linker ?? {})) toolchains.add(key)
  }
  const libraries = Object.keys(profile.libraries ?? {}).sort(compareText)
  assert.ok(libraries.length > 0, 'profile.libraries 为空')
  const series = {
    series: ctx.module.series,
    vendor: ctx.module.vendor,
    subject: ctx.module.subject,
    distribution: ctx.module.skill.distribution,
    parts: ctx.module.parts.map(({ id, package: packageName, pinCount }) => ({ id, package: packageName, pinCount })),
    sdk: {
      version: profile.sdk.version,
      sourceId: ctx.sdkSource.id,
      treeSha256: ctx.verified[ctx.sdkSource.id].slice('sha256-tree:'.length),
      libraries,
      toolchains: [...toolchains].sort(compareText),
    },
    sources: ctx.sources.sources.map((source) => ({
      id: source.id,
      kind: source.kind,
      version: source.version,
      digest: ctx.verified[source.id],
    })),
    excluded: [...excludedSources],
    aliases: { signals: { ...aliases.signals }, ipAliases: { ...aliases.ipAliases } },
  }
  assertSchema('series.schema.json', series, seriesFile)
  return series
}

function buildSdkManifest(ctx, semantic) {
  const profile = ctx.profile
  const sdk = profile.sdk
  for (const key of ['drivers', 'driverInclude', 'deviceInclude', 'cmsisInclude', 'system']) {
    assert.ok(typeof sdk?.[key] === 'string' && sdk[key].trim(), `profile.sdk.${key} 缺失`)
  }
  const packId = profile.codegen?.mdk?.packId
  const devicePacks = []
  if (typeof packId === 'string' && packId.trim()) {
    const match = /^(.*)\.(\d+\.\d+\.\d+)$/u.exec(packId)
    assert.ok(match, '无法解析 codegen.mdk.packId: ' + packId)
    devicePacks.push({ id: match[1], version: match[2] })
  }
  const doc = {
    series: ctx.module.series,
    version: sdk.version,
    sourceId: ctx.sdkSource.id,
    treeSha256: ctx.verified[ctx.sdkSource.id].slice('sha256-tree:'.length),
    verification: 'recomputed',
    profile: {
      drivers: sdk.drivers,
      driverInclude: sdk.driverInclude,
      deviceInclude: sdk.deviceInclude,
      cmsisInclude: sdk.cmsisInclude,
      system: sdk.system,
    },
    devicePacks,
    semantic,
  }
  assertSchema('sdk-manifest.schema.json', doc, sdkManifestPath(sdk.version))
  return doc
}

function buildInfo(ctx, chip) {
  const raw = deviceFile(ctx, chip, 'info.json')
  const part = ctx.profile.parts?.[chip]
  assert.ok(part, `profile 缺少料号 ${chip}`)
  const modulePart = ctx.module.parts.find((item) => item.id === chip)
  assert.ok(modulePart, `module.parts 缺少料号 ${chip}`)
  assert.equal(raw.device, chip, `${chip}: info.json.device 与目录名不一致`)
  assert.equal(raw.series, ctx.module.series, `${chip}: info.json.series 不一致`)
  assert.equal(raw.package, part.package, `${chip}: info/package 不一致`)
  assert.equal(raw.package, modulePart.package, `${chip}: module/package 不一致`)
  assert.equal(part.pinCount, modulePart.pinCount, `${chip}: module/profile pinCount 不一致`)
  for (const key of ['flash', 'ram', 'io', 'maxFrequency']) {
    assert.ok(typeof raw[key] === 'string' && raw[key].trim(), `${chip}: info.json.${key} 缺失`)
  }
  assert.ok(Number.isInteger(part.memory?.flashBytes) && part.memory.flashBytes > 0, `${chip}: flashBytes 无效`)
  assert.ok(Number.isInteger(part.memory?.ramBytes) && part.memory.ramBytes > 0, `${chip}: ramBytes 无效`)
  const startupFiles = sortedObject(part.startup ?? {})
  for (const [toolchain, entry] of Object.entries(startupFiles)) {
    assert.ok(typeof entry?.source === 'string' && entry.source.trim() && typeof entry?.target === 'string' && entry.target.trim(),
      `${chip}: startup ${toolchain} 缺 source/target`)
  }
  const libraries = Array.isArray(raw.supportedLibraries) && raw.supportedLibraries.length
    ? raw.supportedLibraries
    : Object.keys(ctx.profile.libraries ?? {}).sort(compareText)
  const doc = {
    series: ctx.module.series,
    chip,
    vendor: ctx.module.vendor,
    package: part.package,
    packagePinCount: modulePart.pinCount,
    core: raw.core,
    flashKb: raw.flash,
    ramKb: raw.ram,
    ioCount: raw.io,
    maxFrequencyMhz: raw.maxFrequency,
    supportedLibraries: libraries,
    device: part.device,
    memory: { flashBytes: part.memory.flashBytes, ramBytes: part.memory.ramBytes },
    startupFiles,
    linker: sortedObject(part.linker ?? {}),
    sdkVersion: ctx.profile.sdk.version,
    raw,
  }
  assert.ok(typeof doc.core === 'string' && doc.core.trim(), `${chip}: info.json.core 缺失`)
  assert.ok(typeof doc.device === 'string' && doc.device.trim(), `${chip}: profile part.device 缺失`)
  assertSchema('info.schema.json', doc, chipPath(chip, 'info.json'))
  return doc
}

function loadAliases(ctx) {
  const file = join(ctx.dataDir, 'v3-aliases.json')
  if (!existsSync(file)) return { signals: {}, ipAliases: {} }
  const parsed = readJson(file)
  assert.ok(parsed && parsed.signals === undefined || typeof parsed.signals === 'object' && !Array.isArray(parsed.signals), 'v3-aliases.json.signals 必须是对象')
  assert.ok(parsed.ipAliases === undefined || typeof parsed.ipAliases === 'object' && !Array.isArray(parsed.ipAliases), 'v3-aliases.json.ipAliases 必须是对象')
  const signals = parsed.signals ?? {}
  const ipAliases = parsed.ipAliases ?? {}
  for (const [key, value] of [...Object.entries(signals), ...Object.entries(ipAliases)]) {
    assert.ok(typeof key === 'string' && key && typeof value === 'string' && value, 'v3-aliases.json 映射值必须是非空字符串')
  }
  return { signals, ipAliases }
}

function normalizeSignal(signal, aliases) {
  return Object.hasOwn(aliases, signal) ? aliases[signal] : signal
}

function buildPins(ctx, chip, aliases) {
  const raw = deviceFile(ctx, chip, 'pins.json')
  const part = ctx.profile.parts[chip]
  assert.equal(raw.package, part.package, `${chip}: pins/package 不一致`)
  const pkg = parsePackageName(part.package)
  assert.equal(pkg.pinCount, part.pinCount, `${chip}: 封装脚数与 profile 不一致`)
  assert.ok(Array.isArray(raw.pins) && raw.pins.length === pkg.pinCount, `${chip}: pins 数量与封装脚数不一致`)
  const numbers = new Map()
  const gpioPads = new Map()
  const pins = raw.pins.map((pin) => {
    assert.ok(Number.isInteger(pin.number) && pin.number >= 1 && pin.number <= pkg.pinCount, `${chip}: 引脚号非法 ${pin.number}`)
    assert.ok(!numbers.has(pin.number), `${chip}: 引脚号重复 ${pin.number}`)
    numbers.set(pin.number, pin)
    assert.ok(typeof pin.pad === 'string' && pin.pad.trim(), `${chip}: 引脚 ${pin.number} 缺少 pad`)
    const isGpio = /^P[A-Z]\d+$/u.test(pin.pad)
    if (isGpio) {
      assert.ok(!gpioPads.has(pin.pad), `${chip}: GPIO pad 重复 ${pin.pad}`)
      assert.ok(typeof pin.port === 'string' && pin.port.trim(), `${chip}: ${pin.pad} 缺少 port`)
      assert.ok(typeof pin.pin === 'string' && pin.pin.trim(), `${chip}: ${pin.pad} 缺少 pin`)
      gpioPads.set(pin.pad, new Set())
    }
    const fixedFunctions = []
    const alternateFunctions = []
    const seenSignals = gpioPads.get(pin.pad) ?? new Set()
    for (const fn of pin.functions ?? []) {
      assert.ok(fn && typeof fn.signal === 'string' && fn.signal.trim(), `${chip}: 引脚 ${pin.number} 功能缺少 signal`)
      const signal = normalizeSignal(fn.signal, aliases)
      if (pin.pad && isGpio) {
        const functionKey = `${signal}#${fn.af === undefined ? 'fixed' : fn.af}`
        assert.ok(!seenSignals.has(functionKey), `${chip}: ${pin.pad} 功能重复 ${signal} af=${fn.af ?? 'fixed'}`)
        seenSignals.add(functionKey)
      }
      if (fn.af !== undefined) {
        assert.ok(Number.isInteger(fn.af) && fn.af >= 0 && fn.af <= 15, `${chip}: ${pin.pad} AF 越界 ${fn.af}`)
        assert.ok(typeof fn.value === 'string' && fn.value.trim(), `${chip}: ${pin.pad} AF ${fn.af} 缺少 value`)
        const entry = { signal, af: fn.af, macro: fn.value }
        if (typeof fn.description === 'string' && fn.description) entry.description = fn.description
        if (typeof fn.shareGroup === 'string' && fn.shareGroup) entry.shareGroup = fn.shareGroup
        alternateFunctions.push(entry)
      } else {
        fixedFunctions.push({ ...fn, signal })
      }
    }
    return {
      number: pin.number,
      pad: pin.pad,
      ...(pin.port ? { port: pin.port } : {}),
      ...(pin.pin ? { gpioPin: pin.pin } : {}),
      direction: derivePinDirection(pin.number, pkg.pinCount),
      fixedFunctions,
      alternateFunctions,
      additionalFunctions: [],
      raw: pin,
    }
  }).sort((a, b) => a.number - b.number)
  assert.equal(numbers.size, pkg.pinCount, `${chip}: 引脚号不连续或缺失`)
  const doc = {
    chip,
    package: {
      name: part.package,
      packtype: pkg.packtype,
      pintype: pkg.pintype,
      pinsize: pkg.pinsize,
      pinCount: pkg.pinCount,
      geometry: 'quad',
    },
    pins,
  }
  assertSchema('pins.schema.json', doc, chipPath(chip, 'pins.json'))
  return doc
}

function buildPeripherals(ctx, chip, coverage, { files, allowIncomplete, missingFacts, warnings }) {
  const raw = deviceFile(ctx, chip, 'ips.json')
  assert.ok(raw && typeof raw.instances === 'object' && !Array.isArray(raw.instances), `${chip}: ips.json.instances 无效`)
  const instances = {}
  for (const [name, entry] of Object.entries(raw.instances).sort(([a], [b]) => compareText(a, b))) {
    assert.ok(entry && typeof entry.ipType === 'string' && entry.ipType, `${chip}: 实例 ${name} 缺少 ipType`)
    assert.ok(typeof entry.profile === 'string' && entry.profile, `${chip}: 实例 ${name} 缺少 profile`)
    assert.ok(entry.rcc && typeof entry.rcc === 'object' && !Array.isArray(entry.rcc), `${chip}: 实例 ${name} 缺少 rcc`)
    instances[name] = entry
  }
  const coverageTypes = new Set((coverage.items ?? []).map((item) => item.ipType))
  for (const [name, entry] of Object.entries(instances)) {
    assert.ok(coverageTypes.has(entry.ipType), `${chip}: 实例 ${name} 的 ipType=${entry.ipType} 未出现在 coverage.json`)
  }
  const ipTypes = (coverage.items ?? []).map((item) => ({
    ipType: item.ipType,
    status: item.status,
    scope: item.scope ?? null,
    instances: Object.entries(instances).filter(([, entry]) => entry.ipType === item.ipType).map(([name]) => name).sort(compareText),
    gaps: Array.isArray(item.gaps) ? item.gaps : [],
  }))
  const ipTypeNames = [...new Set((coverage.items ?? []).map((item) => item.ipType))].sort(compareText)
  const parameters = {}
  for (const ipType of ipTypeNames) {
    assert.match(ipType, /^[A-Za-z0-9_-]+$/u, '无效 ipType: ' + ipType)
    const rel = `ips/${ipType}/parameters.json`
    const sourceFile = join(ctx.dataDir, rel)
    if (!existsSync(sourceFile)) {
      if (!allowIncomplete) throw new Error(`${chip}: 缺少参数目录 data/${rel}`)
      const missing = `data/${rel}`
      if (!missingFacts.includes(missing)) missingFacts.push(missing)
      warnings.push(`${chip}: 缺少参数目录 ${missing}`)
      continue
    }
    parameters[ipType] = rel
    files.set(rel, readFileSync(sourceFile))
  }
  const gaps = []
  for (const item of coverage.items ?? []) {
    for (const gap of item.gaps ?? []) gaps.push({ ipType: item.ipType, gap })
  }
  for (const gap of coverage.gaps ?? []) gaps.push({ ipType: null, gap })
  const doc = {
    series: ctx.module.series,
    chip,
    instances,
    ipTypes,
    parameters,
    coverage: {
      format: coverage.format,
      series: coverage.series,
      middleware: coverage.middleware ?? null,
      gaps: coverage.gaps ?? [],
    },
    gaps,
  }
  assertSchema('peripherals.schema.json', doc, chipPath(chip, 'peripherals.json'))
  return doc
}

function buildNvic(ctx, chip, instanceNames) {
  const raw = deviceFile(ctx, chip, 'nvic.json')
  assert.ok(raw && typeof raw.vectors === 'object' && !Array.isArray(raw.vectors), `${chip}: nvic.json.vectors 无效`)
  const seenNumbers = new Set()
  const rows = []
  for (const [name, vector] of Object.entries(raw.vectors)) {
    assert.ok(Number.isInteger(vector?.number) && vector.number >= 0, `${chip}: ${name} 缺少有效中断编号`)
    assert.ok(!seenNumbers.has(vector.number), `${chip}: 中断编号重复 ${vector.number}`)
    seenNumbers.add(vector.number)
    assert.ok(Array.isArray(vector.instances), `${chip}: ${name} instances 不是数组`)
    for (const instance of vector.instances) {
      assert.ok(instanceNames.has(instance) || isSystemInstance(instance), `${chip}: 未知实例 ${instance}（${name}）`)
    }
    rows.push({ name, number: vector.number, label: vector.label ?? '', instances: vector.instances })
  }
  rows.sort((a, b) => a.number - b.number || compareText(a.name, b.name))
  const vectors = Object.fromEntries(rows.map(({ name, number, label, instances }) => [name, { number, label, instances }]))
  const irq_nvic = rows.map(({ name, number, label, instances }) => ({
    irq: name,
    number,
    comment: label,
    targets: instances,
  }))
  const doc = { chip, vectors, irq_nvic }
  assertSchema('nvic.schema.json', doc, chipPath(chip, 'nvic.json'))
  return doc
}

function buildDma(ctx, chip, instanceNames) {
  const raw = deviceFile(ctx, chip, 'dma.json')
  assert.ok(Array.isArray(raw?.channels), `${chip}: dma.channels 不是数组`)
  const channelNames = new Set()
  const channels = raw.channels.map((channel) => {
    assert.ok(typeof channel?.name === 'string' && channel.name && typeof channel?.irq === 'string' && channel.irq,
      `${chip}: dma channel 缺少 name/irq`)
    assert.ok(!channelNames.has(channel.name), `${chip}: dma channel 重复 ${channel.name}`)
    channelNames.add(channel.name)
    return { name: channel.name, irq: channel.irq }
  }).sort((a, b) => compareText(a.name, b.name))
  assert.ok(raw.requests && typeof raw.requests === 'object' && !Array.isArray(raw.requests), `${chip}: dma.requests 无效`)
  const requests = {}
  for (const instance of Object.keys(raw.requests).sort(compareText)) {
    assert.ok(instanceNames.has(instance), `${chip}: dma 请求实例不存在 ${instance}`)
    const rows = raw.requests[instance]
    assert.ok(Array.isArray(rows), `${chip}: dma.requests.${instance} 不是数组`)
    const seenRequest = new Set()
    const normalized = rows.map((row) => {
      for (const key of ['request', 'direction', 'transfer', 'hal', 'handleField']) {
        assert.ok(typeof row?.[key] === 'string' && row[key].trim(), `${chip}: dma ${instance} 缺少 ${key}`)
      }
      if (row.ll !== undefined && row.ll !== null) assert.ok(typeof row.ll === 'string', `${chip}: dma ${instance} ${row.request} ll 类型无效`)
      assert.ok(!seenRequest.has(row.request), `${chip}: dma ${instance} 请求重复 ${row.request}`)
      seenRequest.add(row.request)
      assert.ok(Array.isArray(row.channels) && row.channels.length > 0, `${chip}: dma ${row.request} 缺少通道`)
      for (const channel of row.channels) assert.ok(channelNames.has(channel), `${chip}: dma ${row.request} 引用未知通道 ${channel}`)
      return {
        request: row.request,
        direction: row.direction,
        transfer: row.transfer,
        hal: row.hal,
        ll: typeof row.ll === 'string' && row.ll.trim() ? row.ll : null,
        handleField: row.handleField,
        channels: [...row.channels],
      }
    }).sort((a, b) => compareText(a.request, b.request))
    requests[instance] = normalized
  }
  const doc = { chip, channels, requests }
  assertSchema('dma.schema.json', doc, chipPath(chip, 'dma.json'))
  return doc
}

function buildClock(ctx) {
  const raw = readContextJson(ctx, 'clock.json')
  assert.ok(Array.isArray(raw.nodes) && raw.nodes.length > 0, 'clock.json 缺少 nodes')
  const ids = new Set()
  for (const node of raw.nodes) {
    assert.ok(typeof node?.id === 'string' && node.id, 'clock.json 节点缺少 id')
    assert.ok(!ids.has(node.id), 'clock.json 节点 id 重复: ' + node.id)
    ids.add(node.id)
  }
  for (const node of raw.nodes) {
    if (node.inid !== undefined) assert.ok(ids.has(node.inid), `clock.json ${node.id} 引用未知 inid=${node.inid}`)
    for (const option of node.options ?? []) {
      if (option && typeof option.source === 'string' && option.source && !ids.has(option.source)) {
        assert.ok(option.source.startsWith('external:') || option.source === 'NONE' || option.source === '', `clock.json ${node.id} 选项引用未知 source=${option.source}`)
      }
    }
  }
  const consumerPaths = raw.consumerPaths ?? {}
  for (const [name, path] of Object.entries(consumerPaths)) {
    assert.ok(Array.isArray(path), `clock.json consumerPaths.${name} 不是数组`)
    for (const id of path) assert.ok(ids.has(id), `clock.json consumerPaths.${name} 引用未知节点 ${id}`)
  }
  const doc = {
    format: raw.format,
    series: raw.series,
    vendor: raw.vendor,
    source: raw.source,
    nodes: raw.nodes,
    consumerPaths,
    formulas: raw.formulas ?? {},
    gaps: raw.gaps ?? [],
  }
  assert.equal(doc.series, ctx.module.series, 'clock.json 系列不一致')
  assertSchema('clock.schema.json', doc, clockFile)
  return doc
}

function buildEvidence(ctx, { chips, facts }) {
  const sourceIds = new Set(ctx.sources.sources.map((source) => source.id))
  for (const [key, entries] of Object.entries(facts)) {
    assert.ok(Array.isArray(entries), `evidence-map facts.${key} 不是数组`)
    for (const entry of entries) {
      if (entry?.source_id !== undefined) assert.ok(sourceIds.has(entry.source_id), `evidence-map ${key} 引用未知来源 ${entry.source_id}`)
    }
  }
  const derived = []
  const canonicalData = [
    { field: 'clock', origin: 'canonical-data', source: 'data/clock.json' },
  ]
  for (const chip of chips) {
    derived.push(
      { field: `chips/${chip}/pins[].direction`, ruleId: 'quad-quarter-start-left-v1', inputs: [`data/devices/${chip}/pins.json`] },
      { field: `chips/${chip}/pins[].package`, ruleId: 'package-rules/1', inputs: [`data/devices/${chip}/pins.json`, 'tools/template/package-rules.json'] },
    )
    for (const [field, file] of [
      ['info', 'info.json'],
      ['pins', 'pins.json'],
      ['peripherals', 'ips.json'],
      ['nvic', 'nvic.json'],
      ['dma', 'dma.json'],
    ]) {
      canonicalData.push({ field: `chips/${chip}/${field}`, origin: 'canonical-data', source: `data/devices/${chip}/${file}` })
    }
  }
  const doc = {
    sources: ctx.sources.sources.map((source) => ({
      id: source.id,
      kind: source.kind,
      version: source.version,
      digest: ctx.verified[source.id],
      verification: 'recomputed',
    })),
    facts,
    derived,
    canonicalData,
  }
  assertSchema('evidence.schema.json', doc, evidenceFile)
  return doc
}

export function buildHandoff(ctx, { allowIncomplete = false } = {}) {
  const files = new Map()
  const missingFacts = []
  const warnings = []

  const manifestData = readContextJson(ctx, 'manifest.json')
  assert.equal(manifestData.series, ctx.module.series, 'data/manifest.json 系列不一致')
  for (const part of ctx.module.parts) {
    assert.ok((manifestData.devices ?? []).includes(part.id), `data/manifest.json 缺少料号 ${part.id}`)
  }
  const coverage = readContextJson(ctx, 'coverage.json')
  assert.ok(Array.isArray(coverage.items), 'coverage.json.items 不是数组')
  const coverageSummary = coverageSummaryOf(coverage)
  for (const row of coverageSummary) {
    if (row.partial || row.notCovered) warnings.push(`coverage: ${row.ipType} partial=${row.partial} notCovered=${row.notCovered}`)
  }
  const evidenceMap = readContextJson(ctx, 'evidence-map.json', { optional: true, allowIncomplete, missingFacts })
  const facts = evidenceMap?.facts ?? {}
  const aliases = loadAliases(ctx)

  const seriesDoc = buildSeries(ctx, aliases)
  files.set(seriesFile, jsonBytes(seriesDoc))
  const sdkBundle = buildSdkBundle(ctx)
  const sdkDoc = buildSdkManifest(ctx, sdkBundle.semantic)
  files.set(sdkManifestPath(sdkDoc.version), jsonBytes(sdkDoc))
  for (const [relativePath, bytes] of sdkBundle.files) files.set(relativePath, bytes)
  const clockDoc = buildClock(ctx)
  files.set(clockFile, jsonBytes(clockDoc))

  const chips = ctx.module.parts.map((part) => part.id)
  const docs = new Map()
  for (const chip of chips) {
    const info = buildInfo(ctx, chip)
    const pins = buildPins(ctx, chip, aliases.signals)
    const peripherals = buildPeripherals(ctx, chip, coverage, { files, allowIncomplete, missingFacts, warnings })
    const instanceNames = new Set(Object.keys(peripherals.instances))
    const nvic = buildNvic(ctx, chip, instanceNames)
    const dma = buildDma(ctx, chip, instanceNames)
    docs.set(chip, { info, pins, peripherals, nvic, dma })
  }

  const evidenceDoc = buildEvidence(ctx, { chips, facts })
  files.set(evidenceFile, jsonBytes(evidenceDoc))

  for (const chip of chips) {
    const { info, pins, peripherals, nvic, dma } = docs.get(chip)
    const failedNames = new Set()
    if (evidenceMap === null) failedNames.add('evidence')
    if (missingFacts.some((item) => item.startsWith('ips/'))) failedNames.add('peripherals')
    const checks = readinessChecks.map((name) => ({
      name,
      status: failedNames.has(name) ? 'warn' : 'pass',
      ...(failedNames.has(name) ? { detail: '存在允许的未完成缺口' } : {}),
    }))
    const missing = [...new Set(missingFacts)].sort(compareText)
    const status = missing.length ? 'preview' : 'ready'
    const readiness = {
      series: ctx.module.series,
      chip,
      distribution: ctx.module.skill.distribution,
      status,
      automation: status === 'ready' && ctx.module.skill.distribution === 'distributable' ? 'auto_allowed' : 'review_required',
      structural: { checks },
      missingFacts: missing,
      conflicts: [],
      warnings: [...warnings],
    }
    assertSchema('readiness.schema.json', readiness, chipPath(chip, 'readiness.json'))
    files.set(chipPath(chip, 'info.json'), jsonBytes(info))
    files.set(chipPath(chip, 'pins.json'), jsonBytes(pins))
    files.set(chipPath(chip, 'peripherals.json'), jsonBytes(peripherals))
    files.set(chipPath(chip, 'nvic.json'), jsonBytes(nvic))
    files.set(chipPath(chip, 'dma.json'), jsonBytes(dma))
    files.set(chipPath(chip, 'readiness.json'), jsonBytes(readiness))
  }

  for (const schemaFile of schemaFiles) {
    const source = join(schemaDir, schemaFile)
    assert.ok(existsSync(source), '缺少 schema 源文件: ' + schemaFile)
    files.set(`schemas/${schemaFile}`, readFileSync(source))
  }

  const complete = missingFacts.length === 0
  const fileEntries = Object.fromEntries([...files.entries()].sort(([a], [b]) => compareText(a, b)).map(([rel, bytes]) => [
    rel,
    { sha256: sha256(bytes), bytes: bytes.length },
  ]))
  const manifest = {
    format: HANDOFF_FORMAT,
    schemaVersion: HANDOFF_SCHEMA_VERSION,
    series: ctx.module.series,
    vendor: ctx.module.vendor,
    subject: ctx.module.subject,
    distribution: ctx.module.skill.distribution,
    sdk: {
      version: sdkDoc.version,
      sourceId: sdkDoc.sourceId,
      treeSha256: sdkDoc.treeSha256,
      verification: 'recomputed',
    },
    parts: ctx.module.parts.map(({ id, package: packageName, pinCount }) => ({ id, package: packageName, pinCount })),
    files: fileEntries,
    complete,
    coverageSummary,
    warnings: [...warnings].sort(compareText),
  }
  assertSchema('handoff-manifest.schema.json', manifest, manifestFile)
  files.set(manifestFile, jsonBytes(manifest))
  return { files, manifest, missingFacts }
}

export function writeHandoff(ctx, outRoot, opts = {}) {
  const root = resolve(outRoot ?? OUTPUT_ROOT)
  const { files, manifest, missingFacts } = buildHandoff(ctx, opts)
  mkdirSync(root, { recursive: true })
  const target = join(root, ctx.module.series)
  const stageRoot = mkdtempSync(join(root, '.stage-'))
  const stage = join(stageRoot, ctx.module.series)
  let installed = false
  let backup
  try {
    for (const [rel, bytes] of files) {
      const file = join(stage, rel)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, bytes)
    }
    // verify staged content before replacing target
    verifyHandoff(ctx, stageRoot, opts)
    if (existsSync(target)) {
      backup = join(root, `.${ctx.module.series}.backup-${process.pid}-${Date.now()}`)
      renameSync(target, backup)
    }
    try {
      renameSync(stage, target)
      installed = true
    } catch (error) {
      if (backup && existsSync(backup) && !existsSync(target)) renameSync(backup, target)
      throw error
    }
    if (backup && existsSync(backup)) rmSync(backup, { recursive: true, force: true })
    return { target, manifest, missingFacts }
  } finally {
    if (existsSync(stageRoot)) rmSync(stageRoot, { recursive: true, force: true })
    if (installed && backup && existsSync(backup)) rmSync(backup, { recursive: true, force: true })
  }
}

function listFiles(dir, prefix = '') {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) out.push(...listFiles(join(dir, entry.name), rel))
    else if (entry.isFile()) out.push(rel)
    else throw new Error('交接目录包含非普通文件: ' + rel)
  }
  return out.sort(compareText)
}

export function verifyHandoff(ctx, root, { allowIncomplete = false } = {}) {
  const rootDir = resolve(root)
  assert.ok(existsSync(rootDir) && statSync(rootDir).isDirectory(), '--root 不是目录: ' + rootDir)
  const target = join(rootDir, ctx.module.series)
  assert.ok(existsSync(target) && statSync(target).isDirectory(), '交接产物目录不存在: ' + target)
  const actualManifestPath = join(target, manifestFile)
  assert.ok(existsSync(actualManifestPath), '缺少 ' + manifestFile)
  const manifest = readJson(actualManifestPath)
  assertSchema('handoff-manifest.schema.json', manifest, manifestFile)
  assert.equal(manifest.series, ctx.module.series, '清单 series 不匹配')
  assert.equal(manifest.vendor, ctx.module.vendor, '清单 vendor 不匹配')
  assert.equal(manifest.subject, ctx.module.subject, '清单 subject 不匹配')
  assert.equal(manifest.distribution, ctx.module.skill.distribution, '清单 distribution 不匹配')
  const sdkSource = ctx.sdkSource
  assert.equal(manifest.sdk.sourceId, sdkSource.id, '清单 SDK sourceId 不匹配')
  assert.equal(manifest.sdk.version, ctx.profile.sdk.version, '清单 SDK 版本不匹配')
  assert.equal(manifest.sdk.treeSha256, ctx.verified[sdkSource.id].slice('sha256-tree:'.length), '清单 SDK treeSha256 不匹配')

  const actualFiles = listFiles(target)
  const listed = Object.keys(manifest.files).sort(compareText)
  const expectedSet = new Set([...listed, manifestFile])
  for (const rel of actualFiles) assert.ok(expectedSet.has(rel), '交接目录包含清单外文件: ' + rel)
  for (const rel of listed) {
    assert.notEqual(rel, manifestFile, '清单 files 不能包含自身')
    const file = join(target, rel)
    assert.ok(existsSync(file), '清单文件缺失: ' + rel)
    const bytes = readFileSync(file)
    assert.equal(sha256(bytes), manifest.files[rel].sha256, `SHA-256 不符: ${rel}`)
    assert.equal(bytes.length, manifest.files[rel].bytes, `字节数不符: ${rel}`)
  }
  if (!allowIncomplete) {
    assert.equal(manifest.complete, true, '清单 complete 不是 true')
    for (const chip of ctx.module.parts.map((part) => part.id)) {
      const readiness = readJson(join(target, chipPath(chip, 'readiness.json')))
      assert.equal(readiness.status, 'ready', `${chip}: readiness.status 不是 ready`)
      assert.equal(readiness.missingFacts.length, 0, `${chip}: missingFacts 非空`)
      assert.equal(readiness.conflicts.length, 0, `${chip}: conflicts 非空`)
    }
  }

  // Re-generate from canonical data and compare byte-for-byte (also validates all schemas/invariants).
  const expected = buildHandoff(ctx, { allowIncomplete })
  const expectedFiles = [...expected.files.keys()].sort(compareText)
  assert.deepEqual(actualFiles, expectedFiles, '交接产物文件集合与当前数据生成结果不一致')
  for (const rel of expectedFiles) {
    const actual = readFileSync(join(target, rel))
    const wanted = expected.files.get(rel)
    assert.ok(actual.equals(wanted), '交接产物与当前数据生成结果不一致: ' + rel)
  }
  return manifest
}

export function describeResult(ctx, result) {
  return {
    format: HANDOFF_FORMAT,
    series: ctx.module.series,
    target: result.target,
    complete: result.manifest.complete,
    files: Object.keys(result.manifest.files).length + 1,
    missingFacts: result.missingFacts,
  }
}
