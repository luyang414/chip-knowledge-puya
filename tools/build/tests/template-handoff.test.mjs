import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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

function mkdirSyncRecursive(dir) {
  mkdirSync(dir, { recursive: true })
}

function createMinimalSdk(ctx, root) {
  const sdkPath = ctx.sdkSource.path
  const write = (relative, text) => {
    const file = join(root, sdkPath, relative)
    mkdirSyncRecursive(dirname(file))
    writeFileSync(file, text, 'utf8')
  }
  write('Drivers/PY32F072E_HAL_Driver/Inc/py32f072e_hal_usart.h', `#ifndef PY32F072E_HAL_USART_H
#define PY32F072E_HAL_USART_H
#define IS_USART_BAUDRATE(__BAUDRATE__) ((__BAUDRATE__) <= 4500000U)
#define USART_CR1_UE (0x1U << 0U)
#define __HAL_RCC_USART_CLK_ENABLE() do { } while(0)
/** @brief USART configuration structure. */
typedef struct {
  uint32_t BaudRate;
} USART_InitTypeDef;
/**
 * @brief Initialize the USART module.
 * @param husart pointer to a USART handle structure
 * @retval HAL status
 */
HAL_StatusTypeDef HAL_USART_Init(USART_TypeDef *husart);
#endif
`)
  write('Drivers/PY32F072E_HAL_Driver/Src/py32f072e_hal_usart.c', `HAL_StatusTypeDef HAL_USART_Init(USART_TypeDef *husart)
{
  if (!IS_USART_BAUDRATE(husart->Init.BaudRate)) return HAL_ERROR;
  return HAL_OK;
}
`)
  write('Drivers/CMSIS/Device/PY32F072E/Include/py32f072exb.h', `#define EXTI_LINE_0 0x00000001U
typedef enum {
  WWDG_IRQn = 0,
  USART2_IRQn = 28
} IRQn_Type;
`)
  write('Projects/PY32F072E-STK/Example/USART/USART_HyperTerminal_Polling/Src/main.c', `int main(void)
{
  __HAL_RCC_USART_CLK_ENABLE();
  HAL_USART_Init(0);
  return 0;
}
`)
  write('Projects/PY32F072E-STK/Example/USART/USART_HyperTerminal_Polling/README.txt', '功能描述：USART polling example\nFunction descriptions: USART polling example\n')
}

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
  if (ctx.sdkSource) createMinimalSdk(ctx, root)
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

test('exports SDK contracts, cmsis irqs and index with manifest digests', (t) => {
  const { ctx } = createFixture(t)
  const { files, manifest } = buildHandoff(ctx)
  const contractRel = 'sdk/1.1.2/template-contract/USART.json'
  const irqRel = 'sdk/1.1.2/cmsis/irqs.json'
  const indexRel = 'sdk/1.1.2/indexes/sdk-index.json'
  for (const rel of [contractRel, irqRel, indexRel]) {
    assert.ok(files.has(rel), 'missing sdk file: ' + rel)
    assert.ok(manifest.files[rel], 'manifest missing sdk file: ' + rel)
  }
  const contract = JSON.parse(files.get(contractRel).toString('utf8'))
  assert.equal(contract.contract_version, '1.1')
  assert.equal(contract.schema_version, '1.1')
  assert.equal(contract.parser_version, manifest.files[contractRel] ? JSON.parse(files.get('sdk/1.1.2/manifest.json').toString('utf8')).semantic.parser.version : '')
  assert.equal(contract.identity.module, 'USART')
  assert.equal(contract.identity.sdk_version, '1.1.2')
  assert.equal(contract.identity.source_id, ctx.sdkSource.id)
  assert.equal(contract.integrity.source_sha256, manifest.sdk.treeSha256)
  assert.equal(contract.delivery.source_mode, 'knowledge_contract')
  assert.equal(contract.delivery.publish_state, 'published')
  assert.ok(contract.facts.api.some((item) => item.name === 'HAL_USART_Init' && item.evidence_refs.length > 0))
  assert.ok(contract.facts.macros.some((item) => item.name === 'USART_CR1_UE'))
  assert.ok(contract.facts.validators.some((item) => item.name === 'IS_USART_BAUDRATE'))
  assert.ok(contract.facts.examples.some((item) => item.name === 'USART_HyperTerminal_Polling'))
  assert.ok(contract.template_projection.dependencies.categories.clock.values.length > 0)
  assert.ok(contract.fact_resolution.initialization.value.includes('HAL_USART_Init'))
  assert.ok(contract.fact_resolution.capabilities.evidence_refs.length > 0)
  for (const [refs, table] of [
    [contract.facts.api, 'facts.api'],
    [contract.facts.macros, 'facts.macros'],
    [contract.facts.validators, 'facts.validators'],
    [contract.facts.types, 'facts.types'],
    [contract.facts.examples, 'facts.examples']
  ]) {
    for (const row of refs) {
      for (const ref of row.evidence_refs ?? []) {
        assert.ok(contract.evidence[ref], `${table} 引用未知证据 ${ref}`)
      }
    }
  }
  for (const [ref, entry] of Object.entries(contract.evidence)) {
    assert.equal(entry.source_id, ctx.sdkSource.id, 'evidence source_id: ' + ref)
    assert.equal(entry.source_sha256, manifest.sdk.treeSha256, 'evidence source_sha256: ' + ref)
    assert.equal(entry.authority, 'sdk')
    assert.equal(entry.status, 'observed')
  }
  const irqs = JSON.parse(files.get(irqRel).toString('utf8'))
  assert.equal(irqs.irqs.find((item) => item.name === 'USART2_IRQn')?.sources[0].file, 'py32f072exb.h')
  const index = JSON.parse(files.get(indexRel).toString('utf8'))
  assert.ok(index.macros.USART_CR1_UE)
  assert.ok(index.irqs.includes('USART2_IRQn'))
  const sdkManifest = JSON.parse(files.get('sdk/1.1.2/manifest.json').toString('utf8'))
  assert.equal(sdkManifest.semantic.contracts.USART.sha256, manifest.files[contractRel].sha256)
  assert.equal(sdkManifest.semantic.cmsis.irqs.sha256, manifest.files[irqRel].sha256)
  assert.equal(sdkManifest.semantic.indexes.sdkIndex.sha256, manifest.files[indexRel].sha256)
})

test('rejects missing SDK source', (t) => {
  const { root, ctx } = createFixture(t)
  rmSync(join(root, ctx.sdkSource.path), { recursive: true, force: true })
  assert.throws(() => buildHandoff(ctx), /SDK 源目录不存在/)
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
