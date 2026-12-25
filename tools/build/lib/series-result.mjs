import assert from 'node:assert/strict'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readJson } from '../series.mjs'

export function applySeriesResult(root, module, result) {
  const read = path => readJson(join(root, path))
  const write = (path, value) => writeFileSync(join(root, path), JSON.stringify(value, null, 2) + '\n')
  const compare = (path, expected) => assert.deepEqual(read(path), expected, `候选转换与解析结果不符：${path}`)

  assert.deepEqual(result.issues, [], '系列解析问题尚未处理')
  compare('clock.json', result.clock)
  compare(`project/profiles/${module.series}.json`, result.profile)

  const products = new Map(result.products.map(product => [product.part, product]))
  assert.equal(products.size, result.products.length, '解析产品表含重复料号')
  const pinouts = new Map()
  for (const pinout of result.pinouts) {
    for (const id of pinout.parts) {
      assert.ok(!pinouts.has(id), `解析脚位表含重复料号：${id}`)
      pinouts.set(id, pinout)
    }
  }
  assert.equal(products.size, module.parts.length, '解析产品表与系列料号范围不符')
  assert.equal(pinouts.size, module.parts.length, '解析脚位表与系列料号范围不符')

  const pinIdentity = ({ number, pad, functions = [] }) => [number, pad, functions]
  for (const { id, package: packageName } of module.parts) {
    const base = `devices/${id}/`
    const product = products.get(id)
    const pinout = pinouts.get(id)
    assert.equal(product?.package, packageName, `${id} 的解析产品封装不符`)
    assert.equal(pinout?.package, packageName, `${id} 的解析脚位封装不符`)
    assert.deepEqual(read(base + 'pins.json').pins.map(pinIdentity), pinout.pins.map(pinIdentity), `${id} 的候选脚位或复用与解析结果不符`)
    assert.deepEqual(read(base + 'ips.json').instances, result.byPart[id].instances, `${id} 的候选实例与解析结果不符`)
    compare(base + 'nvic.json', result.resourcesByPart[id].nvic)
    compare(base + 'dma.json', result.resourcesByPart[id].dma)
    const info = base + 'info.json'
    write(info, { ...read(info), specifications: product.fields })
  }
  write('products.json', { products: result.products })
  write('package-pinouts.json', { pinouts: result.pinouts })
  write('evidence-map.json', { ...read('evidence-map.json'), facts: result.facts })

  const manifest = read('manifest.json')
  for (const ip of manifest.coveredIpTypes) {
    assert.match(ip, /^[A-Za-z0-9_-]+$/u, '无效的外设目录')
    rmSync(join(root, 'ips', ip), { recursive: true, force: true })
  }
  write('manifest.json', { ...manifest, coveredIpTypes: [], ipGuides: {} })
  write('coverage.json', { ...read('coverage.json'), items: [] })
}
