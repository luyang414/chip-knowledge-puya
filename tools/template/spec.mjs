import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const HANDOFF_FORMAT = 'puya-mcu-template-handoff/1'
export const HANDOFF_SCHEMA_VERSION = 1
export const PACKAGE_RULES_FORMAT = 'puya-template-package-rules/1'
export const OUTPUT_ROOT = 'build/template-handoff'
export const HANDOFF_PARSER = Object.freeze({ name: 'puya-sdk-facts', version: '1.0.0' })

const here = dirname(fileURLToPath(import.meta.url))
export const packageRules = JSON.parse(readFileSync(join(here, 'package-rules.json'), 'utf8'))
export const legacyLoaderSynthesized = Object.freeze({
  resolvedInputs: '由 V3 适配层从 series.json 与 chips/<chip>/info.json 合成（含 resolved_versions.sdk_root）',
  sdkManifest: '由 V3 适配层从 sdk/<version>/manifest.json、series.json、chips/<chip>/info.json、chips/<chip>/readiness.json 合成 sdk.series/schema_version/completeness.complete/delivery.publish_state/parser.version',
  sdkContracts: '阶段 4A 由 chip-knowledge-research facts local-sdk-contract 生成本地临时合同；阶段 4B 改为 puya sdk/<version>/template-contract/*.json',
})

export const manifestFile = 'handoff-manifest.json'
export const seriesFile = 'series.json'
export const clockFile = 'clock.json'
export const evidenceFile = 'evidence.json'
export const sdkManifestPath = version => `sdk/${version}/manifest.json`
export const chipPath = (chip, file) => `chips/${chip}/${file}`
export const chipFiles = Object.freeze(['info.json', 'pins.json', 'peripherals.json', 'nvic.json', 'dma.json', 'readiness.json'])
export const schemaFiles = Object.freeze([
  'handoff-manifest.schema.json',
  'series.schema.json',
  'info.schema.json',
  'pins.schema.json',
  'peripherals.schema.json',
  'nvic.schema.json',
  'dma.schema.json',
  'clock.schema.json',
  'evidence.schema.json',
  'readiness.schema.json',
  'sdk-manifest.schema.json',
])

export const readinessChecks = Object.freeze([
  'schema', 'sources', 'info', 'pins', 'af', 'clock', 'peripherals', 'nvic', 'dma', 'sdk', 'evidence',
])

// 系统资源不属于 ips.json.instances，但合法的 NVIC 向量可以引用它们。
export const systemInstancePatterns = Object.freeze([
  /^(FLASH|RCC|GPIO|DMA|PWR|EXTI)$/u,
  /^DMA\d*_Channel\d+$/u,
  /^DMA\d+$/u,
])

export const excludedSources = Object.freeze([
  'middleware/**',
  'calculations.json',
  'project/profile.json',
  'ips/**/README.md',
  'ips/**/peripheral-*.json',
])

export function isSystemInstance(name) {
  return systemInstancePatterns.some((pattern) => pattern.test(String(name)))
}

export function parsePackageName(name) {
  const match = /^([A-Z]+)(\d+)$/u.exec(String(name ?? ''))
  assert.ok(match, '无效封装名：' + name)
  const family = match[1]
  const pinCount = Number(match[2])
  const rule = packageRules.families[family]
  assert.ok(rule, '未登记的封装类型：' + family)
  assert.ok(rule.quad === true, '封装类型暂不支持四向推导：' + family)
  assert.ok(Number.isSafeInteger(pinCount) && pinCount > 0 && pinCount % packageRules.directionRule.divisor === 0,
    '封装脚数不能按四向规则分组：' + name)
  return { name: String(name), family, pintype: rule.pintype, pinCount, packtype: family, pinsize: String(pinCount) }
}

export function derivePinDirection(pinNumber, pinCount) {
  const { divisor, sides } = packageRules.directionRule
  assert.ok(Number.isSafeInteger(pinCount) && pinCount > 0 && pinCount % divisor === 0, '封装脚数不能按四向规则分组：' + pinCount)
  assert.ok(Number.isSafeInteger(pinNumber) && pinNumber >= 1 && pinNumber <= pinCount, '引脚号超出范围：' + pinNumber)
  const side = Math.floor((pinNumber - 1) / (pinCount / divisor))
  return sides[side]
}
