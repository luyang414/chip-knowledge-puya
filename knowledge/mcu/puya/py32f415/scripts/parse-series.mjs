import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readZip } from '../../../../../tools/build/lib/studio-assets.mjs'
import { extractOfficeSource } from '../../../../../tools/vendor-knowledge/office-sources.mjs'
import { seriesResultFormat } from '../../../../../tools/vendor-knowledge/request.mjs'
import { readSourceFile, sha256, verifySource } from '../../../../../tools/vendor-knowledge/sources.mjs'

const read = name => JSON.parse(readFileSync(new URL('../' + name, import.meta.url), 'utf8'))
const alias = signal => signal.replace(/^RCC_(?=MCO\d$)/, '').replace(/^I2C1_/, 'I2C_')
const sameSet = (actual, expected, label) => assert.deepEqual([...actual].sort(), [...expected].sort(), label)

function section(rows, title, next, start = 0) {
  const first = rows.findIndex((row, index) => index >= start && title.test(row[0]))
  const end = rows.findIndex((row, index) => index > first && next.test(row[0]))
  assert.ok(first >= 0 && end > first, '找不到数据手册表：' + title)
  return rows.slice(first + 1, end).map((cells, index) => ({ cells, number: first + index + 2 }))
}

function inventory(rows, emit, sourceId) {
  const [header, ...specs] = section(rows, /^表\s*1-\s*1 /, /^2\s*\./)
  const columns = header.cells.flatMap((id, index) => /^PY32\w+$/.test(id) ? [[id, index]] : [])
  assert.ok(columns.length, '产品表缺少原厂料号')
  const products = new Map()
  for (const [part, column] of columns) {
    let category = ''
    const fields = []
    for (const { cells, number } of specs) {
      if (!cells[column]) continue
      category = cells[0] || category
      const field = [category, cells[1]].filter(Boolean).join(' / ')
      fields.push({ field, value: cells[column], evidenceKey: 'table:products' })
      if (!products.has(part)) emit('products', part + ':' + field, part, sourceId, 'Sheet1!R' + number)
    }
    const data = { part, package: fields.find(({ field }) => field === '封装')?.value, evidenceKey: 'table:products', fields }
    if (products.has(part)) assert.deepEqual(products.get(part), data, '重复料号规格不一致：' + part)
    else products.set(part, data)
  }
  const positions = new Map()
  const af = new Map()
  const pinRows = section(rows, /^表\s*3-\s*2 /, /^3\s*\.\s*1\s*\./)
  const pinColumn = pinRows.find(({ cells }) => cells.includes('端口名')).cells.indexOf('端口名')
  const extraColumn = pinRows.find(({ cells }) => cells.includes('附加功能')).cells.indexOf('附加功能')
  assert.ok(pinColumn > 0 && extraColumn > pinColumn, '引脚表列不完整')
  for (const { cells, number } of pinRows) {
    if (!/^\d+$/.test(cells[0])) continue
    const name = cells[pinColumn]
    const pad = name.split(/[_(-]/)[0]
    const additional = cells[extraColumn]
    positions.set(Number(cells[0]), { name, pad, locator: 'Sheet1!R' + number,
      ...(additional && additional !== '-' && { additional: additional.split(/\s+/) }) })
  }
  let selectors = []
  for (const { cells, number } of section(rows, /^3\s*\.\s*1\s*\./, /^4\s*\./, pinRows.at(-1).number)) {
    if (/^Port[A-Z]$/.test(cells[0])) {
      selectors = cells.flatMap((value, index) => /^AF\d+$/.test(value) ? [[Number(value.slice(2)), index]] : [])
    } else if (/^P[A-Z]\d+$/.test(cells[0])) {
      af.set(cells[0], selectors.filter(([, index]) => cells[index] && !/^[-—]$/.test(cells[index]))
        .map(([value, index]) => [value, cells[index], 'Sheet1!R' + number + 'C' + (index + 1)]))
    }
  }
  return { products, positions, af }
}

export function parseSeries(request, sourcesRoot) {
  const { target, sources } = request
  const workbook = sources.find(({ kind }) => kind === 'datasheet-summary')
  const manual = sources.find(({ kind }) => kind === 'reference')
  const sdk = sources.find(({ kind }) => kind === 'sdk')
  const book = extractOfficeSource(verifySource(sourcesRoot, workbook).bytes, 'xlsx', 'Sheet1')
  const reference = extractOfficeSource(verifySource(sourcesRoot, manual).bytes, 'docx').content
  assert.ok(reference.some(block => block.text?.includes('系统时钟结构图')), '参考手册缺少时钟结构图')
  const items = []
  const add = (step, key, part, sourceId, locator) => items.push({ step, key, parts: [part], sourceId, locator })
  const { products, positions, af } = inventory(book.content, add, workbook.id)
  const profile = read('data/project/profiles/' + target.series + '.json')
  const clock = read('data/clock.json')
  const { facts } = read('data/evidence-map.json')
  facts['table:products'][0].locator = '数据手册表 1-1'
  facts['table:pins'][0].locator = '数据手册表 3-2'
  facts['table:af'].forEach((ref, index) => { ref.locator = '数据手册表 3-' + (index + 3) })
  facts['table:clock'] = [{ ...facts['clock.tree'][0], locator: '参考手册图 6-1' }]
  const sdkFile = path => readSourceFile(sourcesRoot, sdk.path + '/' + path).toString('utf8')
  const packId = profile.codegen.mdk.packId
  const packPath = `Pack/MDK/${packId}.pack`
  const [, packVendor, packName, packVersion] = /^(\w+)\.(\w+)\.(\d+\.\d+\.\d+)$/.exec(packId) ?? []
  const pdscPath = `${packVendor}.${packName}.pdsc`
  const pdsc = readZip(readSourceFile(sourcesRoot, sdk.path + '/' + packPath)).get(pdscPath)?.toString('utf8')
  assert.ok(pdsc?.includes(`<vendor>${packVendor}</vendor>`) && pdsc.includes(`<name>${packName}</name>`)
    && pdsc.includes(`<release version="${packVersion}"`), 'SDK MDK 设备包 ID 不符')
  const sdkEvidence = (path, match) => {
    const line = sdkFile(path).split(/\r?\n/).findIndex(line => line.includes(match)) + 1
    assert.ok(line > 0, `SDK 缺少 ${path} / ${match}`)
    return { source_id: sdk.id, sdk_path: sdk.path.split('/').at(-1) + '/' + path, line, match }
  }
  const dmaHeader = profile.sdk.driverInclude + '/py32f415_hal_dma.h'
  const rccHeader = profile.sdk.driverInclude + '/py32f415_hal_rcc.h'
  facts['table:dma'] = [sdkEvidence(dmaHeader, '#define DMA_CHANNEL_MAP_UART1_RX')]
  const sdkDma = sdkFile(dmaHeader)
  const sdkRcc = sdkFile(rccHeader)
  const byPart = {}
  const resourcesByPart = {}
  const parts = []
  const pinouts = []
  for (const [id, product] of products) {
    const part = profile.parts[id]
    assert.equal(part.package, product.package, '工程 profile 封装与原件不符')
    const pinoutId = product.package + '-' + id
    parts.push({ id, package: product.package, pinoutId })
    const base = 'data/devices/' + id + '/'
    const pins = read(base + 'pins.json').pins.map(pin => {
      const original = positions.get(pin.number)
      assert.equal(pin.pad, original?.pad, `脚位 ${pin.number} 与原件不符`)
      add('pins', pinoutId + ':pin:' + pin.number, id, workbook.id, original.locator)
      const routes = af.get(pin.pad) ?? []
      sameSet(pin.functions?.filter(fn => fn.af !== undefined).map(fn => `${fn.af}:${alias(fn.signal)}`) ?? [],
        routes.map(([number, signal]) => `${number}:${alias(signal)}`), pin.pad + ' AF 与原件不符')
      for (const [number, signal, locator] of routes) add('pins', pinoutId + ':' + pin.pad + ':AF' + number + ':' + signal, id, workbook.id, locator)
      return { ...pin, name: original.name, ...(original.additional && { additional: original.additional }) }
    })
    assert.equal(pins.length, positions.size)
    pinouts.push({ package: product.package, parts: [id], pins })
    const nvic = read(base + 'nvic.json')
    const dma = read(base + 'dma.json')
    const { instances } = read(base + 'ips.json')
    const startupPath = part.startup['MDK-ARM'].source
    const startup = sdkFile(startupPath).split(/^__Vectors_End\b/m)[0]
    const handlers = [...startup.matchAll(/\bDCD\s+(\w+)\s*;/g)].map(([, name]) => name).slice(16)
    const headerPath = profile.sdk.deviceInclude + '/' + part.device.toLowerCase().replace(/b$/, 'B') + '.h'
    const header = sdkFile(headerPath)
    const irq = new Map([...header.matchAll(/\b(\w+_IRQn)\s*=\s*(\d+)\b/g)].map(([, name, number]) => [name, Number(number)]))
    sameSet(Object.keys(nvic.vectors), irq.keys(), 'NVIC 向量覆盖与 SDK 不符')
    for (const [name, { number }] of Object.entries(nvic.vectors)) {
      assert.equal(irq.get(name), number, name + ' 设备头编号不符')
      assert.equal(handlers[number], name.replace(/_IRQn$/, '_IRQHandler'), name + ' 启动向量不符')
      add('resources', 'NVIC:' + name + ':' + number, id, sdk.id, startupPath + '#' + handlers[number])
    }
    const requests = Object.values(dma.requests).flat()
    const macros = [...sdkDma.matchAll(/^#define\s+(DMA_CHANNEL_MAP_\w+)\s+\d+U\b/gm)].map(([, name]) => name)
    sameSet(requests.map(row => row.hal), macros.filter(name => name !== 'DMA_CHANNEL_MAP_END'), 'DMA 请求与 SDK 不符')
    for (const { hal } of requests) add('resources', 'DMA:' + hal, id, sdk.id, dmaHeader + '#' + hal)
    for (const [instance, { rcc }] of Object.entries(instances)) {
      if (!rcc.halEnable) continue
      assert.ok(sdkRcc.includes(`#define ${rcc.halEnable}(`), `SDK 缺少 ${rcc.halEnable}`)
      const bit = `RCC_${rcc.enableRegister}_${rcc.enableBit}`
      assert.ok(new RegExp(`^#define\\s+${bit}\\s`, 'm').test(header), `SDK 缺少 ${bit}`)
      add('resources', 'RCC:' + instance + ':' + bit, id, sdk.id, headerPath + '#' + bit)
    }
    for (const node of clock.nodes) {
      add('resources', 'clock:' + node.id, id, manual.id, '图 6-1；ADC §13.3.9')
      const inputs = node.inid ? [[node.inid, 'input']] : (node.options ?? []).filter(option => option.source).map(option => [option.source, option.value])
      for (const [input, selection] of inputs) add('resources', `clock:${node.id}:${selection}:${input}`, id, manual.id, '图 6-1；ADC §13.3.9')
    }
    const mdkPath = startupPath.replace(/[^/]+$/, 'Project.uvprojx')
    const project = sdkFile(mdkPath)
    assert.ok(project.includes(`<Device>${part.device}</Device>`), 'SDK MDK 器件不符')
    const memory = type => /\((0x[\da-f]+),(0x[\da-f]+)\)/i.exec(project.match(new RegExp(type + '\\([^)]*\\)'))?.[0])?.slice(1).map(Number)
    assert.deepEqual(memory('IROM'), [0x08000000, part.memory.flashBytes], 'SDK MDK Flash 不符')
    assert.deepEqual(memory('IRAM'), [0x20000000, part.memory.ramBytes], 'SDK MDK SRAM 不符')
    const packDevice = pdsc.split(`<device Dname="${part.device}">`)[1]?.split('</device>')[0]
    const packMemory = type => new RegExp(`id="${type}1"[^>]+start="(0x[\\da-f]+)"\\s+size="(0x[\\da-f]+)"`, 'i')
      .exec(packDevice ?? '')?.slice(1).map(Number)
    assert.deepEqual(packMemory('IROM'), [0x08000000, part.memory.flashBytes], 'SDK 设备包 Flash 不符')
    assert.deepEqual(packMemory('IRAM'), [0x20000000, part.memory.ramBytes], 'SDK 设备包 SRAM 不符')
    facts['profile:Device'] = [sdkEvidence(mdkPath, `<Device>${part.device}</Device>`)]
    for (const key of ['Device', 'IRAM', 'IROM']) add('profile', id + ':' + key, id, sdk.id, mdkPath + '#' + key)
    add('profile', id + ':PackID', id, sdk.id, `${packPath}#${pdscPath}/${part.device}`)
    byPart[id] = { instances }
    resourcesByPart[id] = { nvic, dma }
  }
  assert.deepEqual(parts.map(({ id, package: name }) => [id, name]),
    request.parts.map(({ id, package: name }) => [id, name]), '原件产品表与系列登记不符')
  return { dependencies: book.dependencies, result: {
    coverage: { parts, items }, products: [...products.values()], pinouts, clock, byPart, resourcesByPart, profile, facts, issues: []
  } }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , requestFile, sourcesRoot, output] = process.argv
  const requestBytes = readFileSync(requestFile)
  const request = JSON.parse(requestBytes)
  const { result, dependencies } = parseSeries(request, sourcesRoot)
  writeFileSync(output, JSON.stringify({ format: seriesResultFormat, target: request.target, requestDigest: sha256(requestBytes), ...result }, null, 2) + '\n')
  console.log(JSON.stringify({ dependencies, sourceDigests: Object.fromEntries(request.sources
    .map(source => [source.id, source.digest ?? 'sha256:' + source.sha256])) }))
}
