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
    ...profile.codegen.hal.modules.flatMap((entry) => entry.sources),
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

export function checkBundle({ query, knowledgeDir, manifest, evidenceFacts, fail }) {
  let checked = 0
  execFileSync(process.execPath, ['--test', join(moduleRoot, 'tests', 'clock.test.cjs')], { stdio: 'inherit' })

  const target = {
    packageId: manifest.package_id, packageVersion: manifest.version,
    device: 'PY32F415C1BTH', package: 'LQFP48'
  }
  const pin = query(knowledgeDir, { ...target, action: 'pin', pad: 'PB13' })
  if (pin.status !== 'ok' || pin.data.number !== 1
    || !pin.data.functions.some((entry) => entry.signal === 'UART1_TX' && entry.af === 12)) {
    fail('bundled pin table does not match PB13 / UART1_TX AF12')
  }
  checked += 1

  const nvic = JSON.parse(readFileSync(join(knowledgeDir, 'devices', target.device, 'nvic.json'), 'utf8'))
  if (nvic.vectors.PVD_IRQn?.number !== 1 || nvic.vectors.TAMPER_IRQn?.number !== 2
    || nvic.vectors.DMA1_Channel1_IRQn?.number !== 12) {
    fail('NVIC numbers do not match the SDK startup order')
  }
  if (!Array.isArray(nvic.sourceConflicts) || nvic.sourceConflicts.length !== 2) {
    fail('NVIC source conflicts are not recorded')
  }
  checked += 1

  const clock = {
    HSI_SRC: 24000000, HSI_DIV: 'div1', PLL_SRC_SEL: 'HSI', PLL_MUL: 2,
    SYSCLK_SEL: 'PLL', AHB_DIV: 'div1', APB1_DIV: 'div1', APB2_DIV: 'div1'
  }
  const timer = query(knowledgeDir, { ...target, action: 'rcc', instance: 'TIM2', clock: { values: clock } })
  if (timer.status !== 'ok' || timer.data.frequencyHz !== 48000000) fail('TIM2 clock resolution failed')
  checked += 1
  const missing = query(knowledgeDir, {
    ...target, action: 'rcc', instance: 'TIM2',
    clock: { values: { HSI_SRC: 24000000, HSI_DIV: 'div1', SYSCLK_SEL: 'HSISYS', AHB_DIV: 'div1' } }
  })
  if (missing.status !== 'missing_input' || !missing.missing.includes('APB1_DIV')) fail('TIM2 missing input was not reported')
  checked += 1
  if (evidenceFacts > 0) {
    const uart = query(knowledgeDir, { ...target, action: 'rcc', instance: 'UART1', includeFrequency: false })
    if (uart.data?.evidence_status?.gate !== 'mapped') fail('UART1 gate evidence is missing')
    checked += 1
  }
  return checked
}
