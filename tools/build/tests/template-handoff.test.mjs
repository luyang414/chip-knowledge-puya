import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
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
