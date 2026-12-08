import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateProfile } from '../../../../../vendors/puya/project-generate/contract/model.mjs'

const moduleRoot = join(dirname(fileURLToPath(import.meta.url)), '..')

export function checkGenerationProfile({ root, skillRoot, module, dataManifest, safeRelative, fail }) {
  const profiles = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')).projectProfiles
  if (!Array.isArray(profiles) || profiles.length === 0) fail('projectProfiles is missing')
  if (!profiles.every(safeRelative)) fail('projectProfiles contains an invalid path')
  const profileRel = profiles[0]
  const profilePath = join(root, profileRel)
  if (!existsSync(profilePath)) fail(`generation profile is missing: ${profileRel}`)
  const profile = JSON.parse(readFileSync(profilePath, 'utf8'))
  if (profile.profileFormat !== 'mcu-project-profile/1') fail('generation profile format is invalid')
  if (profile.series !== module.series) fail(`generation profile series mismatch: ${profile.series}`)
  if (profile.sdk?.version !== dataManifest.codeReference?.sdkVersion) {
    fail(`generation profile SDK version mismatch: ${String(profile.sdk?.version)}`)
  }
  for (const part of module.parts) {
    const target = profile.parts?.[part.id]
    if (target === undefined) fail(`generation profile is missing part ${part.id}`)
    if (target.package !== part.package || target.pinCount !== part.pinCount) {
      fail(`generation profile package mismatch for ${part.id}`)
    }
  }
  validateProfile(profile)
  const sdkBase = join(skillRoot, 'references', 'sources', 'sdk')
  if (!existsSync(sdkBase)) fail('SDK source directory is missing')
  const sdkRoot = readdirSync(sdkBase, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(sdkBase, entry.name))
    .find((directory) => existsSync(join(directory, 'Drivers')))
  if (sdkRoot === undefined) fail('SDK root with Drivers directory is missing')
  const sdkPaths = [
    profile.sdk?.drivers,
    profile.sdk?.system,
    ...profile.codegen.hal.modules.flatMap(module => module.sources),
    ...Object.values(profile.libraries ?? {}).flatMap((library) => [
      ...(library.copyTrees ?? []).map((tree) => tree.source),
      ...(library.sources ?? []),
    ]),
    ...Object.values(profile.parts ?? {}).flatMap((part) => [
      ...Object.values(part.startup ?? {}).map((startup) => startup.source),
      ...Object.values(part.linker ?? {}).filter((linker) => linker.kind === 'sdk').map((linker) => linker.source),
    ]),
  ].filter((value) => value !== undefined)
  for (const relative of sdkPaths) {
    if (!safeRelative(relative)) fail(`SDK path is invalid: ${String(relative)}`)
    if (!existsSync(join(sdkRoot, relative))) fail(`SDK path is missing: ${relative}`)
  }
}

export function checkBundle({ query, skillDir, knowledgeDir, manifest, bundledSources, sdkRoot, evidenceFacts,
  safeRelative, readUtf8, fail }) {
  let checked = 0
  execFileSync(process.execPath, ['--test', join(moduleRoot, 'tests', 'query-calculations.test.cjs')], {
    env: { ...process.env, MCU_CALC_TEST_PACK: knowledgeDir }
  })

  const peripheralTarget = {
    packageId: manifest.package_id, packageVersion: manifest.version, device: 'PY32F072R1BT7-E', package: 'LQFP64'
  }
  const middlewareCoverage = query(knowledgeDir, { ...peripheralTarget, action: 'coverage' })
  if (middlewareCoverage.status !== 'ok') fail('bundled coverage query failed')
  for (const [id, entry] of Object.entries(middlewareCoverage.data.middleware ?? {})) {
    const request = { ...peripheralTarget, instance: id }
    const guide = query(knowledgeDir, { ...request, action: 'guide' })
    const parameters = query(knowledgeDir, { ...request, action: 'parameters' })
    if (guide.status !== 'ok' || entry.guide !== `references/knowledge/${guide.data.path}`
      || parameters.status !== 'ok' || parameters.data.parameters?.Activated?.type !== 'boolean') {
      fail(`bundled middleware query incomplete for ${id}`)
    }
    checked += 2
    if (entry.sdkVersion !== bundledSources.contents.sdk.version || !safeRelative(entry.guide)
      || !manifest.files.some(({ path }) => path === entry.guide)) {
      fail(`invalid SDK version or guide for middleware ${id}`)
    }
    if (!safeRelative(entry.sdkPath) || !safeRelative(entry.examplesPath)
      || !Array.isArray(entry.examples) || entry.examples.length === 0 || !entry.examples.every(safeRelative)) {
      fail(`invalid SDK or example paths for middleware ${id}`)
    }
    const root = join(skillDir, bundledSources.contents.sdk.root)
    for (const relative of [entry.sdkPath, ...entry.examples.map(example => join(entry.examplesPath, example))]) {
      if (!existsSync(join(root, relative))) fail(`missing SDK source for middleware ${id}: ${relative}`)
    }
  }
  checked += 1
  for (const [instance, ip] of [['ADC1', 'ADC'], ['TIM14', 'TIM']]) {
    const request = { ...peripheralTarget, instance }
    const config = query(knowledgeDir, { ...request, action: 'peripheral_config' })
    if (config.status !== 'ok' || Buffer.byteLength(JSON.stringify(config, null, 2), 'utf8') > 10 * 1024
      || !config.data.constraints.every(({ verified, evidence_refs }) => verified && evidence_refs?.length > 0)) {
      fail(`bundled peripheral_config ${instance} is missing, oversized or lacks evidence`)
    }
    checked += 1
    const fields = JSON.parse(readFileSync(join(knowledgeDir, 'ips', ip, 'peripheral-fields.json'), 'utf8'))
    for (const { sdkPath } of fields) {
      const result = query(knowledgeDir, { ...request, action: 'peripheral_fields', field: sdkPath })
      if (result.status !== 'ok' || result.data.evidence_status !== 'mapped') fail(`bundled peripheral_fields ${sdkPath} lacks evidence`)
      const { values, validators, evidence_refs: refs } = result.data
      if (validators?.length === 1) {
        const [validator] = validators
        const options = refs.flatMap(({ sdk_path, line }) => {
          if (!sdk_path) return []
          const lines = readUtf8(join(sdkRoot, sdk_path)).split(/\r?\n/).slice(line - 1)
          if (!lines[0]?.startsWith(`#define ${validator}(`)) return []
          const end = lines.findIndex((row) => !row.trimEnd().endsWith('\\'))
          return [...lines.slice(0, end + 1).join(' ').matchAll(/==\s+([A-Z][A-Z0-9_]+)/g)].map(([, value]) => value)
        })
        if (options.length !== values?.length || !options.every((option) => values.includes(option))) {
          fail(`bundled peripheral_fields ${sdkPath} differs from SDK validator ${validator}`)
        }
      }
      checked += 1
    }
  }
  for (const instance of ['SPI1', 'I2C1']) {
    const res = query(knowledgeDir, {
      device: 'PY32F072C1BT7-E', packageVersion: manifest.version,
      action: 'resolve', instance, clock: { measured: { pclkHz: 8000000 } }
    })
    if (res.status !== 'ok' || res.data?.resources?.guide?.status !== 'ok') {
      fail(`resolve with guide ${instance}: ${JSON.stringify(res).slice(0, 200)}`)
    }
    checked += 1
  }
  const verification = query(knowledgeDir, {
    device: 'PY32F072C1BT7-E', packageVersion: manifest.version,
    action: 'verify', instances: ['USART1'],
    selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' },
    selectedPins: { RX: { pad: 'PA10', af: 1 } }, occupiedPins: [],
    clock: { values: { HSI_SRC: 16000000, SYSCLK_SEL: 'HSISYS', AHB_DIV: 'div2', APB_DIV: 'div1' } },
    build: { command: 'UV4 -b demo.uvprojx', exitCode: 0, artifact: 'build/demo.axf', artifactSha256: 'sha256:' + 'a'.repeat(64), sourceManifestSha256: 'sha256:' + 'b'.repeat(64) }
  })
  if (verification.status !== 'ok') fail(`verify: ${JSON.stringify(verification).slice(0, 300)}`)
  checked += 1

  const adc = query(knowledgeDir, {
    device: 'PY32F072C1BT7-E', packageVersion: manifest.version,
    action: 'rcc', instance: 'ADC1', includeFrequency: true,
    clock: { values: { HSI_SRC: 16000000, SYSCLK_SEL: 'HSISYS', AHB_DIV: 'div2', APB_DIV: 'div1', ADC_DIV: 'div4' } }
  })
  if (adc.status !== 'ok' || adc.data?.frequencyHz !== 2000000) fail(`ADC clock: ${JSON.stringify(adc).slice(0, 300)}`)
  const tim = query(knowledgeDir, {
    device: 'PY32F072C1BT7-E', packageVersion: manifest.version,
    action: 'rcc', instance: 'TIM2', includeFrequency: true,
    clock: { values: { HSI_SRC: 16000000, SYSCLK_SEL: 'HSISYS', AHB_DIV: 'div1', APB_DIV: 'div2' } }
  })
  if (tim.status !== 'ok' || tim.data?.frequencyHz !== 16000000) fail(`TIM clock: ${JSON.stringify(tim).slice(0, 300)}`)
  const missing = query(knowledgeDir, {
    device: 'PY32F072C1BT7-E', packageVersion: manifest.version,
    action: 'rcc', instance: 'TIM2', includeFrequency: true,
    clock: { values: { HSI_SRC: 16000000, SYSCLK_SEL: 'HSISYS', AHB_DIV: 'div1' } }
  })
  if (missing.status !== 'missing_input' || !missing.missing?.includes('APB_DIV')) fail(`TIM missing input: ${JSON.stringify(missing).slice(0, 300)}`)
  const fixture = (variant) => JSON.parse(readFileSync(join(moduleRoot, 'tests', 'fixtures', `clock-values.${variant}.json`), 'utf8'))
  for (const [variant, instance, hz, valid, conflict] of [
    ['usb-rm', 'USB', 48_000_000, true, undefined],
    ['usb-sdk', 'USB', 48_000_000, null, 'usb-sdk'],
  ]) {
    const { part, packageName, values } = fixture(variant)
    const result = query(knowledgeDir, {
      packageId: manifest.package_id, packageVersion: manifest.version, device: part,
      package: packageName, action: 'rcc', instance, clock: { values },
    })
    if (result.status !== 'ok' || result.data?.frequencyHz !== hz || result.data?.valid !== valid
      || result.data?.sourceConflict !== conflict) {
      fail(`bundled rcc ${variant}/${instance}: ${JSON.stringify(result)}`)
    }
    checked += 1
  }
  const gateOnly = query(knowledgeDir, {
    device: 'PY32F072C1BT7-E', packageVersion: manifest.version,
    action: 'rcc', instance: 'TIM2'
  })
  if (gateOnly.status !== 'ok' || Object.hasOwn(gateOnly.data ?? {}, 'frequencyHz')) fail(`TIM gate-only: ${JSON.stringify(gateOnly).slice(0, 300)}`)
  if (evidenceFacts > 0) {
    if (!Array.isArray(adc.data?.evidence_refs?.divider) || adc.data.evidence_refs.divider.length === 0) fail('ADC divider evidence refs are missing')
    if (adc.data?.evidence_status?.divider !== 'mapped') fail('ADC divider evidence status is missing')
    if (!Array.isArray(tim.data?.evidence_refs?.multiplier) || tim.data.evidence_refs.multiplier.length === 0) fail('TIM multiplier evidence refs are missing')
    const pins = query(knowledgeDir, {
      device: 'PY32F072R1BT7-E', packageVersion: manifest.version,
      action: 'pins', instance: 'USART1', signals: ['TX', 'RX']
    })
    const rx = pins.data?.candidates?.RX?.find(({ pad, af }) => pad === 'PA10' && af === 1)
    const pc4 = pins.data?.candidates?.TX?.find(({ pad }) => pad === 'PC4')
    if (pins.status !== 'ok' || !Array.isArray(rx?.evidence_refs) || pc4?.evidence_status !== undefined || pc4?.evidence_refs !== undefined) {
      fail(`USART1 pin evidence is not candidate-specific: ${JSON.stringify(pins).slice(0, 300)}`)
    }
    const resolved = query(knowledgeDir, {
      device: 'PY32F072R1BT7-E', packageVersion: manifest.version,
      action: 'resolve', instance: 'USART1',
      selections: { Mode: 'Asynchronous', DataDirection: 'RX', HardwareFlowControl: 'disable' }
    })
    const resolvedTx = resolved.data?.resources?.pins?.USART1_TX?.find(({ pad, af }) => pad === 'PA9' && af === 1)
    const resolvedPc4 = resolved.data?.resources?.pins?.USART1_TX?.find(({ pad }) => pad === 'PC4')
    if (!Array.isArray(resolvedTx?.evidence_refs) || resolvedPc4?.evidence_status !== undefined || resolvedPc4?.evidence_refs !== undefined) {
      fail(`resolve resources.pins evidence is missing: ${JSON.stringify(resolved).slice(0, 300)}`)
    }
  }
  return checked + 4
}
