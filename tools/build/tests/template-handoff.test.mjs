import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildHandoff, verifyHandoff, writeHandoff } from '../../template/handoff.mjs'
import {
  HANDOFF_FORMAT,
  HANDOFF_SCHEMA_VERSION,
  derivePinDirection,
  isSystemInstance,
  parsePackageName,
  schemaFiles,
} from '../../template/spec.mjs'
import { validateSchema } from '../../template/schema-validate.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const schemaDir = join(here, '..', '..', 'template', 'schemas')
const seriesDir = resolve(here, '..', '..', '..', 'knowledge', 'mcu', 'puya', 'py32f072e')

function createFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'template-handoff-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dataDir = join(root, 'data')
  cpSync(join(seriesDir, 'data'), dataDir, { recursive: true })
  const module = JSON.parse(readFileSync(join(seriesDir, 'module.json'), 'utf8'))
  const profile = JSON.parse(readFileSync(join(dataDir, 'project', 'profiles', module.series + '.json'), 'utf8'))
  const sources = JSON.parse(readFileSync(join(seriesDir, 'sources.json'), 'utf8'))
  const manifest = JSON.parse(readFileSync(join(dataDir, 'manifest.json'), 'utf8'))
  const verified = Object.fromEntries(sources.sources.map((source) => [
    source.id,
    source.digest ?? 'sha256:' + source.sha256,
  ]))
  const ctx = {
    series: 'mcu/puya/py32f072e',
    module,
    dataDir,
    sources,
    profile,
    manifest,
    verified,
    sdkSource: sources.sources.find((source) => source.kind === 'sdk'),
    sourcesRoot: root,
  }
  return { root, dataDir, ctx, module }
}

function mutateJson(ctx, relativePath, mutate) {
  const file = join(ctx.dataDir, relativePath)
  const value = JSON.parse(readFileSync(file, 'utf8'))
  mutate(value)
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n')
}

function readinessOf(files, chip) {
  return JSON.parse(files.get(`chips/${chip}/readiness.json`).toString('utf8'))
}

test('template handoff contract constants and schema files are present', () => {
  assert.equal(HANDOFF_FORMAT, 'puya-mcu-template-handoff/1')
  assert.equal(HANDOFF_SCHEMA_VERSION, 1)
  for (const file of schemaFiles) {
    const path = join(schemaDir, file)
    assert.ok(existsSync(path), 'missing schema: ' + file)
    const schema = JSON.parse(readFileSync(path, 'utf8'))
    assert.equal(typeof schema, 'object')
    assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema')
  }
})

test('quad package pin directions start at left and rotate clockwise', () => {
  assert.equal(derivePinDirection(1, 64), 'left')
  assert.equal(derivePinDirection(16, 64), 'left')
  assert.equal(derivePinDirection(17, 64), 'down')
  assert.equal(derivePinDirection(24, 48), 'down')
  assert.equal(derivePinDirection(25, 48), 'right')
  assert.equal(derivePinDirection(48, 48), 'up')
  assert.throws(() => derivePinDirection(1, 33))
})

test('package names resolve to V3 header fields', () => {
  assert.deepEqual(parsePackageName('LQFP64'), {
    name: 'LQFP64', family: 'LQFP', pintype: 'QFP', pinCount: 64, packtype: 'LQFP', pinsize: '64',
  })
  assert.equal(parsePackageName('QFN32').pintype, 'QFP')
  assert.throws(() => parsePackageName('BGA64'))
})

test('system resource whitelist accepts DMA and core resources but not unknown names', () => {
  assert.equal(isSystemInstance('FLASH'), true)
  assert.equal(isSystemInstance('RCC'), true)
  assert.equal(isSystemInstance('DMA1_Channel7'), true)
  assert.equal(isSystemInstance('DMA_Channel8'), true)
  assert.equal(isSystemInstance('USART1'), false)
})

test('schema validation rejects missing required and additional properties', () => {
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['name', 'count'],
    properties: {
      name: { type: 'string', minLength: 1 },
      count: { type: 'integer', minimum: 0 },
    },
  }
  assert.deepEqual(validateSchema(schema, { name: 'a', count: 1 }), [])
  assert.equal(validateSchema(schema, { name: 'a', count: -1 }).length, 1)
  assert.equal(validateSchema(schema, { name: 'a', count: 1, extra: true }).length, 1)
  assert.equal(validateSchema(schema, { name: 'a' }).length, 1)
})

test('builds deterministic handoff and verify catches tampering', (t) => {
  const { root, ctx } = createFixture(t)
  const out = join(root, 'out')
  const first = writeHandoff(ctx, out)
  const second = writeHandoff(ctx, out)
  assert.deepEqual(first.manifest, second.manifest)
  assert.equal(first.manifest.complete, true)
  assert.equal(Object.hasOwn(first.manifest.files, 'handoff-manifest.json'), false)
  assert.ok(first.manifest.files['series.json'])
  assert.equal(readinessOf(buildHandoff(ctx).files, 'PY32F072C1BT7-E').status, 'ready')
  assert.doesNotThrow(() => verifyHandoff(ctx, out))

  const seriesPath = join(first.target, 'series.json')
  writeFileSync(seriesPath, readFileSync(seriesPath, 'utf8') + ' ')
  assert.throws(() => verifyHandoff(ctx, out), /SHA-256|不一致/)
})

test('rejects missing files and invalid pin data', (t) => {
  const missing = createFixture(t)
  rmSync(join(missing.dataDir, 'devices', 'PY32F072C1BT7-E', 'info.json'))
  assert.throws(() => buildHandoff(missing.ctx), /缺少数据文件/)

  const badAf = createFixture(t)
  mutateJson(badAf.ctx, 'devices/PY32F072C1BT7-E/pins.json', (pins) => {
    const pin = pins.pins.find((item) => item.functions.some((fn) => fn.af === 0))
    pin.functions.find((fn) => fn.af === 0).af = 16
  })
  assert.throws(() => buildHandoff(badAf.ctx), /AF 越界/)

  const duplicate = createFixture(t)
  mutateJson(duplicate.ctx, 'devices/PY32F072C1BT7-E/pins.json', (pins) => {
    pins.pins[1].number = pins.pins[0].number
  })
  assert.throws(() => buildHandoff(duplicate.ctx), /引脚号重复/)

  const packageMismatch = createFixture(t)
  mutateJson(packageMismatch.ctx, 'devices/PY32F072C1BT7-E/pins.json', (pins) => {
    pins.package = 'QFN48'
  })
  assert.throws(() => buildHandoff(packageMismatch.ctx), /pins\/package/)
})

test('rejects nvic, dma, clock and evidence conflicts', (t) => {
  const nvicInstance = createFixture(t)
  mutateJson(nvicInstance.ctx, 'devices/PY32F072C1BT7-E/nvic.json', (nvic) => {
    nvic.vectors.WWDG_IRQn.instances.push('NOT_AN_INSTANCE')
  })
  assert.throws(() => buildHandoff(nvicInstance.ctx), /未知实例/)

  const nvicNumber = createFixture(t)
  mutateJson(nvicNumber.ctx, 'devices/PY32F072C1BT7-E/nvic.json', (nvic) => {
    nvic.vectors.PVD_IRQn.number = nvic.vectors.WWDG_IRQn.number
  })
  assert.throws(() => buildHandoff(nvicNumber.ctx), /中断编号重复/)

  const dmaChannel = createFixture(t)
  mutateJson(dmaChannel.ctx, 'devices/PY32F072C1BT7-E/dma.json', (dma) => {
    dma.requests.USART1[0].channels = ['DMA1_Channel99']
  })
  assert.throws(() => buildHandoff(dmaChannel.ctx), /未知通道/)

  const clockNode = createFixture(t)
  mutateJson(clockNode.ctx, 'clock.json', (clock) => {
    clock.consumerPaths.SYSCLK.push('MISSING_NODE')
  })
  assert.throws(() => buildHandoff(clockNode.ctx), /引用未知节点/)

  const evidenceSource = createFixture(t)
  mutateJson(evidenceSource.ctx, 'evidence-map.json', (evidence) => {
    evidence.facts['test.bad'] = [{ source_id: 'UNKNOWN_SOURCE' }]
  })
  assert.throws(() => buildHandoff(evidenceSource.ctx), /引用未知来源/)
})

test('allows missing optional facts only with --allow-incomplete', (t) => {
  const fixture = createFixture(t)
  rmSync(join(fixture.dataDir, 'ips', 'ADC', 'parameters.json'))
  assert.throws(() => buildHandoff(fixture.ctx), /缺少参数目录/)
  const { files, manifest, missingFacts } = buildHandoff(fixture.ctx, { allowIncomplete: true })
  assert.equal(manifest.complete, false)
  assert.deepEqual(missingFacts, ['data/ips/ADC/parameters.json'])
  const readiness = readinessOf(files, 'PY32F072C1BT7-E')
  assert.equal(readiness.status, 'preview')
  assert.equal(readiness.automation, 'review_required')
  assert.equal(readiness.missingFacts.length, 1)
})
