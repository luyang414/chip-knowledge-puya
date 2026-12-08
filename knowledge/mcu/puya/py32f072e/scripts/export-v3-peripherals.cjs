const assert = require('node:assert/strict')
const path = require('node:path')
const { isDeepStrictEqual } = require('node:util')
const { flattenParameterModules, resourceModules } = require('../../../../../tools/lib/parameter-modules.cjs')

// A null source means only the bus clock at the RCC gate is modeled.
const clocks = {
  PVD: ['PVD_SEL', 'APBENR1', 'PWREN', 'PWR'],
  CTC: [null, 'APBENR1', 'CTCEN', 'CTC'],
  IWDG: ['LSI_SRC'],
  WWDG: [null, 'APBENR1', 'WWDGEN', 'WWDG'],
  CAN1: ['CAN_SEL', 'APBENR1', 'CAN1EN', 'CAN1'],
  USB: ['PLL_MUL', 'APBENR1', 'USBEN', 'USB'],
  LPTIM: ['LPTIM_SEL', 'APBENR1', 'LPTIMEN', 'LPTIM'],
  RTC: ['RTC_SEL', 'BDCR', 'RTCEN', 'RTC'],
  COMP1: ['COMP1_SEL', 'APBENR2', 'COMP1EN', 'COMP1'],
  COMP2: ['COMP2_SEL', 'APBENR2', 'COMP2EN', 'COMP2'],
  COMP3: ['COMP3_SEL', 'APBENR2', 'COMP3EN', 'COMP3'],
  OPA1: [null, 'APBENR1', 'OPAEN', 'OPA'],
  OPA2: [null, 'APBENR1', 'OPAEN', 'OPA'],
  OPA3: [null, 'APBENR1', 'OPAEN', 'OPA'],
  DAC1: [null, 'APBENR1', 'DAC1EN', 'DAC1'],
  LCD: ['LSC_SEL', 'APBENR2', 'LCDEN', 'LCD'],
  I2S1: ['SYSCLK_CLK', 'APBENR2', 'SPI1EN', 'SPI1'],
  I2S2: ['SYSCLK_CLK', 'APBENR1', 'SPI2EN', 'SPI2'],
  CRC: [null, 'AHBENR', 'CRCEN', 'CRC'],
  DIV: [null, 'AHBENR', 'DIVEN', 'DIV']
}

const peripheralBusSources = Object.fromEntries(Object.entries(clocks)
  .filter(([, [source]]) => source === null)
  .map(([instance, [, register]]) => [instance, register === 'AHBENR' ? 'HCLK' : 'PCLK']))

const modes = { PVD: 'Source', CTC: 'ClockSource', I2S: 'Mode', LCD: 'DutySelection' }

function setOverride(object, keys, value) {
  const [key, ...rest] = keys
  assert.ok(Object.hasOwn(object, key), 'Unknown V3 override segment: ' + key)
  const updated = { ...object }
  if (rest.length) updated[key] = setOverride(object[key], rest, value)
  else if (value === '$DEL') delete updated[key]
  else updated[key] = value
  return updated
}

function condition(expression, expected) {
  if (expression === undefined || expression === expected) return {}
  if (typeof expression !== 'string') return null
  const raw = expression.replace(/^@get:\s*/, '').trim()
  const bool = /^(!?)\$root\.(\w+)\.value$/.exec(raw)
  if (bool) return { [bool[2]]: { eq: bool[1] ? !expected : expected } }
  const compare = /^\$root\.(\w+)\.value\s*(===|!==)\s*(['"])([A-Za-z0-9_]+)\3$/.exec(raw)
  if (compare) return { [compare[1]]: { [(compare[2] === '===') === expected ? 'eq' : 'notIn']:
    (compare[2] === '===') === expected ? compare[4] : [compare[4]] } }
  if (!expected && raw === "$root.Mode.value === 'disable' || $root.Mode.value.includes('SLAVE')") {
    return { Mode: { in: ['MASTER_TX', 'MASTER_RX'] } }
  }
  if (!expected && raw === "($root.InputPlus.value === 'disable' || $root.InputMinus.value === 'disable')") {
    return { InputPlus: { notIn: ['disable'] }, InputMinus: { notIn: ['disable'] } }
  }
  return null
}

function integer(value) {
  if (!['number', 'string'].includes(typeof value) || !/^(?:-?\d+|0x[\da-f]+)$/i.test(String(value))) return undefined
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

function exportField(field, source, appliesWhen, modeField) {
  const { type, label, value } = source
  const base = { label, ...(Object.keys(appliesWhen).length && { appliesWhen }) }
  if (type === 'checkbox' && typeof value === 'boolean') {
    return {
      ...base, type: 'boolean', templateInitial: value,
      ...(source.signals?.length && { role: 'signal-source', signals: source.signals })
    }
  }
  if (type === 'select' && Array.isArray(source.options) && source.options.length) {
    const options = []
    for (const item of source.options) {
      if (item.disabled === true || item.visible === false) continue
      if ((item.visible !== undefined && item.visible !== true) ||
          (item.disabled !== undefined && item.disabled !== false) ||
          !['string', 'number', 'boolean'].includes(typeof item.value) ||
          String(item.value).startsWith('@')) return null
      options.push({ value: item.value, label: item.label, ...(item.signals?.length && { signals: item.signals }) })
    }
    if (!options.length) return null
    const role = field === modeField ? 'mode' : options.some((item) => item.signals) ? 'signal-add' : undefined
    return { ...base, type: 'enum', options, ...(role && { role }),
      ...(options.some((item) => item.value === value) && { templateInitial: value }) }
  }
  if (type === 'input' || type === 'number') {
    const range = { min: integer(source.min), max: integer(source.max), templateInitial: integer(value) }
    if ((source.min !== undefined && range.min === undefined) ||
        (source.max !== undefined && range.max === undefined) ||
        (value !== undefined && range.templateInitial === undefined)) return null
    return { ...base, type: 'integer', ...range, ...(source.format === 'Hexadecimal' && { format: 'hex' }) }
  }
  return null
}

function exportProfile(ui, ipType) {
  const skipped = []
  const modules = {}
  function group(name, source, inherited) {
    const current = { label: source.label, parameters: {} }
    for (const [key, item] of Object.entries(source)) {
      if (!item?.type || ['span', 'text', 'table'].includes(item.type)) continue
      const visible = condition(item.visible, true)
      const enabled = condition(item.disabled, false)
      // Preserve the known subset. Dynamic V3 state must not become an unconditional option.
      let applicable = null
      if (visible && enabled) {
        const rules = [...Object.entries(inherited), ...Object.entries(visible), ...Object.entries(enabled)]
        applicable = Object.fromEntries(rules)
        if (!rules.every(([field, rule]) => JSON.stringify(applicable[field]) === JSON.stringify(rule))) applicable = null
      }
      if (applicable && item.type === 'collapse') {
        current.groups ??= {}
        current.groups[key] = group(name + '.' + key, item, applicable)
        continue
      }
      const parameter = applicable && exportField(key, item, applicable, modes[ipType])
      if (parameter) current.parameters[key] = parameter
      else if (item.visible !== false && item.disabled !== true) skipped.push(name + '.' + key)
    }
    return current
  }
  for (const name of ['MODE', 'Parameter', 'Filter']) {
    if (ui[name]) modules[name] = group(name, ui[name], {})
  }
  const profile = {
    moduleOrder: [...Object.keys(modules), 'GPIO', 'NVIC', 'DMA'],
    modules: { ...modules, ...resourceModules() },
    ...(skipped.length && { hints: [{
      scope: ipType,
      text: '当前查询未覆盖这些字段的条件或范围。请按实际使用模式，核对包内参考手册、SDK 头文件和对应例程：' + skipped.join('、'),
      basis: [`参考手册 ${ipType} 章节`, `SDK ${ipType} 头文件和例程`]
    }] })
  }
  const definitions = flattenParameterModules(profile)
  assert.ok(Object.keys(definitions).length > 0, 'Missing static fields for ' + ipType)
  for (const definition of Object.values(definitions)) {
    for (const dependency of Object.keys(definition.appliesWhen ?? {})) {
      assert.ok(Object.hasOwn(definitions, dependency), ipType + ' is missing dependency ' + dependency)
    }
  }
  return profile
}

function additionalInstances(templateRoot, ui, profiles, packageName) {
  const instances = {}
  for (const group of Object.values(ui)) {
    for (const [name, row] of Object.entries(group)) {
      if (!Object.hasOwn(clocks, name)) continue
      const { ip_type: ipType, version, config = {} } = row
      const baseProfile = Object.keys(config).length ? version + '/' + name : version
      const catalog = profiles[ipType] ??= { ipType, profiles: {} }
      const raw = require(path.join(templateRoot, 'v3', 'ips', ipType, 'ui', version + '.cjs'))
      const effective = Object.entries(config).reduce((result, [key, value]) =>
        setOverride(result, key.split('.'), value), raw)
      const exported = exportProfile(effective, ipType)
      const profile = Object.hasOwn(catalog.profiles, baseProfile) &&
        !isDeepStrictEqual(catalog.profiles[baseProfile], exported) ? baseProfile + '/' + packageName : baseProfile
      if (Object.hasOwn(catalog.profiles, profile)) assert.deepEqual(catalog.profiles[profile], exported, name)
      else catalog.profiles[profile] = exported
      const [source, enableRegister, enableBit, macro] = clocks[name]
      const rcc = source === null
        ? { source: peripheralBusSources[name], sourceScope: 'bus' }
        : { source }
      if (enableRegister !== undefined) {
        const halEnable = name === 'RTC' ? '__HAL_RCC_RTC_ENABLE' : '__HAL_RCC_' + macro + '_CLK_ENABLE'
        Object.assign(rcc, { enableRegister, enableBit, halEnable })
      }
      instances[name] = { ipType, profile, rcc }
    }
  }
  return instances
}

module.exports = { additionalInstances, peripheralBusSources }
