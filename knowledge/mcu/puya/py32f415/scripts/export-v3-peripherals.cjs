const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { flattenParameterModules, resourceModules, integer, setOverride } = require('../../../../../tools/lib/parameter-modules.cjs')

// A null source means only the bus clock at the RCC gate is modeled.
// [clock node, enable register, enable bit, HAL macro prefix]
const clocks = {
  IWDG: ['LSI_SRC'],
  WWDG: [null, 'APBENR2', 'WWDGEN', 'WWDG'],
  LPTIM: ['LPTIM_SEL', 'APBENR2', 'LPTIMEN', 'LPTIM'],
  PWR: [null, 'APBENR4', 'PWREN', 'PWR'],
  BKP: [null],
  VREFBUF: [null, 'APBENR4', 'VREFBUFEN', 'VREFBUF'],
  ADC1: ['ADC_SEL', 'APBENR4', 'ADC1EN', 'ADC1'],
  ADC2: ['ADC_SEL', 'APBENR4', 'ADC2EN', 'ADC2'],
  COMP1: ['COMP1_SEL', 'APBENR4', 'COMPEN', 'COMP'],
  COMP2: ['COMP2_SEL', 'APBENR4', 'COMPEN', 'COMP'],
  COMP3: ['COMP3_SEL', 'APBENR4', 'COMPEN', 'COMP'],
  DAC: [null, 'APBENR4', 'DACEN', 'DAC'],
  OPA1: [null, 'APBENR4', 'OPAEN', 'OPA'],
  OPA2: [null, 'APBENR4', 'OPAEN', 'OPA'],
  OPA3: [null, 'APBENR4', 'OPAEN', 'OPA'],
  OPA4: [null, 'APBENR4', 'OPAEN', 'OPA'],
  UART1: [null, 'APBENR3', 'UART1EN', 'UART1'],
  UART2: [null, 'APBENR3', 'UART2EN', 'UART2'],
  UART3: [null, 'APBENR3', 'UART3EN', 'UART3'],
  I2C1: [null, 'APBENR3', 'I2C1EN', 'I2C1'],
  SPI1: [null, 'APBENR3', 'SPI1EN', 'SPI1'],
  SPI2: [null, 'APBENR3', 'SPI2EN', 'SPI2'],
  TIM1: [null, 'APBENR1', 'TIM1EN', 'TIM1'],
  TIM2: [null, 'APBENR1', 'TIM2EN', 'TIM2'],
  TIM3: [null, 'APBENR1', 'TIM3EN', 'TIM3'],
  TIM6: [null, 'APBENR1', 'TIM6EN', 'TIM6'],
  TIM7: [null, 'APBENR1', 'TIM7EN', 'TIM7'],
  TIM8: [null, 'APBENR1', 'TIM8EN', 'TIM8'],
  CRC: [null, 'AHBENR1', 'CRCEN', 'CRC']
}

// Bus feeding each instance when only the RCC gate is modeled.
const peripheralBusSources = {
  WWDG: 'PCLK1', BKP: 'PCLK1', DAC: 'PCLK1', PWR: 'PCLK1',
  UART1: 'PCLK1', UART2: 'PCLK1', UART3: 'PCLK2', I2C1: 'PCLK1', SPI2: 'PCLK1',
  TIM2: 'PCLK1', TIM3: 'PCLK1', TIM6: 'PCLK1', TIM7: 'PCLK1',
  VREFBUF: 'PCLK2', OPA1: 'PCLK2', OPA2: 'PCLK2', OPA3: 'PCLK2', OPA4: 'PCLK2', SPI1: 'PCLK2',
  TIM1: 'PCLK2', TIM8: 'PCLK2',
  CRC: 'HCLK'
}

const timerSources = { TIM1: 'TIM_PCLK2', TIM8: 'TIM_PCLK2' }

const modes = { I2C: 'Mode', SPI: 'Mode', UART: 'Mode', LPTIM: 'LPTIMMode', COMP: 'InputPlus', OPA: 'Mode', DAC: 'Enable1' }

function splitTopLevel(expression, separator) {
  const parts = []
  let depth = 0
  let quote = null
  let start = 0
  for (let index = 0; index < expression.length; index += 1) {
    const character = expression[index]
    if (quote) {
      if (character === quote && expression[index - 1] !== '\\') quote = null
    } else if (character === "'" || character === '"') {
      quote = character
    } else if (character === '(' || character === '[') {
      depth += 1
    } else if (character === ')' || character === ']') {
      depth -= 1
    } else if (depth === 0 && expression.startsWith(separator, index)) {
      parts.push(expression.slice(start, index))
      start = index + separator.length
      index += separator.length - 1
    }
  }
  parts.push(expression.slice(start))
  return parts
}

// Translate a template visibility/enable expression into a static rule.
// `expected` is the truth value the expression must have for the rule to hold.
function condition(expression, expected = true) {
  if (expression === undefined || expression === null) return {}
  if (typeof expression === 'boolean') return expression === expected ? {} : null
  if (typeof expression !== 'string') return null
  const raw = expression.replace(/^@get:\s*/, '').trim()
  if (raw === '') return null
  if (raw === 'true') return expected ? {} : null
  if (raw === 'false') return expected ? null : {}
  if (expected) {
    const parts = splitTopLevel(raw, '&&')
    if (parts.length > 1) {
      const merged = {}
      for (const part of parts) {
        const one = condition(part, true)
        if (one === null) return null
        Object.assign(merged, one)
      }
      return merged
    }
  }
  const bool = /^(!?)\$root\.(\w+)\.value$/.exec(raw)
  if (bool) return { [bool[2]]: { eq: bool[1] ? !expected : expected } }
  if (/^!?\$root\.\w+\.visible$/.test(raw)) return {}
  const compare = /^\$root\.(\w+)\.value\s*(===|!==|==|!=)\s*(['"])([A-Za-z0-9_]+)\3$/.exec(raw)
  if (compare) {
    const equal = compare[2] === '===' || compare[2] === '=='
    return equal === expected ? { [compare[1]]: { eq: compare[4] } } : { [compare[1]]: { notIn: [compare[4]] } }
  }
  const includes = /^(!?)\[((?:'[A-Za-z0-9_]+'(?:,\s*)?)+)\]\.includes\(\$root\.(\w+)\.value\)$/.exec(raw.replace(/\s+/g, ''))
  if (includes) {
    const values = [...includes[2].matchAll(/'([^']+)'/g)].map((match) => match[1])
    const positive = includes[1] === ''
    return positive === expected ? { [includes[3]]: { in: values } } : { [includes[3]]: { notIn: values } }
  }
  return null
}

function mergeRule(target, rule, notes) {
  for (const [field, value] of Object.entries(rule)) {
    const current = target[field]
    if (current === undefined) {
      target[field] = value
      continue
    }
    const same = JSON.stringify(current) === JSON.stringify(value)
    if (same) continue
    const left = current.eq !== undefined ? { in: [current.eq] } : current
    const right = value.eq !== undefined ? { in: [value.eq] } : value
    if (left.in && right.in) {
      const intersection = left.in.filter((item) => right.in.includes(item))
      if (intersection.length) target[field] = { in: intersection }
      else {
        notes.push('condition conflict on ' + field)
        delete target[field]
      }
    } else if (left.in && right.notIn) {
      const filtered = left.in.filter((item) => !right.notIn.includes(item))
      if (filtered.length) target[field] = { in: filtered }
      else {
        notes.push('condition conflict on ' + field)
        delete target[field]
      }
    } else {
      notes.push('condition conflict on ' + field)
      delete target[field]
    }
  }
}

function normalizeSignals(signals) {
  if (!Array.isArray(signals)) return undefined
  const names = signals.map((signal) => typeof signal === 'string' ? signal : signal?.name).filter(Boolean)
  return names.length ? names : undefined
}

function exportOption(item, notes, trail) {
  const result = { value: item.value, label: item.label }
  const signals = normalizeSignals(item.signals)
  if (signals) result.signals = signals
  if (item.disabled !== undefined && item.disabled !== false) {
    const when = condition(item.disabled, true)
    if (when === null) notes.push(trail + ' option disabled condition is not static')
    else if (Object.keys(when).length) result.disabledWhen = when
  }
  return result
}

function exportField(field, source, appliesWhen, modeField, notes, trail) {
  const { type, label } = source
  const base = { label, ...(Object.keys(appliesWhen).length && { appliesWhen }) }
  if (type === 'checkbox' && typeof source.value === 'boolean') {
    const signals = normalizeSignals(source.signals)
    return {
      ...base, type: 'boolean', templateInitial: source.value,
      ...(signals && { role: 'signal-source', signals })
    }
  }
  if (type === 'select' && Array.isArray(source.options) && source.options.length) {
    const options = source.options
      .filter((item) => item.visible !== false && item.disabled !== true)
      .filter((item) => ['string', 'number', 'boolean'].includes(typeof item.value) && !String(item.value).startsWith('@'))
      .map((item) => exportOption(item, notes, trail))
    if (!options.length) return null
    const role = field === modeField ? 'mode' : options.some((item) => item.signals) ? 'signal-add' : undefined
    return {
      ...base, type: 'enum', options,
      ...(role && { role }),
      ...(options.some((item) => item.value === source.value) && { templateInitial: source.value })
    }
  }
  if (type === 'input' || type === 'number') {
    const range = { min: integer(source.min), max: integer(source.max), templateInitial: integer(source.value) }
    if ((source.min !== undefined && range.min === undefined) ||
        (source.max !== undefined && range.max === undefined) ||
        (source.value !== undefined && range.templateInitial === undefined)) return null
    return {
      ...base, type: 'integer',
      ...(range.min !== undefined && { min: range.min }),
      ...(range.max !== undefined && { max: range.max }),
      ...(range.templateInitial !== undefined && { templateInitial: range.templateInitial }),
      ...(source.format === 'Hexadecimal' && { format: 'hex' })
    }
  }
  return null
}

function exportProfile(ui, ipType) {
  const notes = []
  const modules = {}
  function group(name, source) {
    const current = { label: source.label, parameters: {} }
    for (const [key, item] of Object.entries(source)) {
      if (!item?.type || ['span', 'text', 'table'].includes(item.type)) continue
      const trail = name + '.' + key
      if (item.visible === false || item.disabled === true) continue
      const appliesWhen = {}
      const visible = condition(item.visible, true)
      if (visible === null) notes.push(trail + ' visible condition is not static')
      else mergeRule(appliesWhen, visible, notes)
      const enabled = condition(item.disabled, false)
      if (enabled === null) notes.push(trail + ' disabled condition is not static')
      else mergeRule(appliesWhen, enabled, notes)
      if (item.type === 'collapse') {
        current.groups ??= {}
        current.groups[key] = group(name + '.' + key, item)
        continue
      }
      const parameter = exportField(key, item, appliesWhen, modes[ipType], notes, trail)
      if (parameter) current.parameters[key] = parameter
      else notes.push(trail)
    }
    return current
  }
  for (const name of ['MODE', 'Parameter', 'Filter']) {
    if (ui[name]) modules[name] = group(name, ui[name])
  }
  const profile = {
    moduleOrder: [...Object.keys(modules), 'GPIO', 'NVIC', 'DMA'],
    modules: { ...modules, ...resourceModules() },
    ...(notes.length && {
      hints: [{
        scope: ipType,
        text: '当前查询未覆盖这些字段的条件或范围。请按实际使用模式，核对包内参考手册、SDK 头文件和对应例程：'
          + [...new Set(notes)].join('、'),
        basis: [`参考手册 ${ipType} 章节`, `SDK ${ipType} 头文件和例程`]
      }]
    })
  }
  const definitions = flattenParameterModules(profile)
  assert.ok(Object.keys(definitions).length > 0, 'Missing static fields for ' + ipType)
  for (const definition of Object.values(definitions)) {
    for (const dependency of Object.keys(definition.appliesWhen ?? {})) {
      if (Object.hasOwn(definitions, dependency)) continue
      delete definition.appliesWhen[dependency]
      if (Object.keys(definition.appliesWhen).length === 0) delete definition.appliesWhen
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
        setOverride(result, key.split('.'), value, { allowNewField: true }), raw)
      const exported = exportProfile(effective, ipType)
      const profile = Object.hasOwn(catalog.profiles, baseProfile) &&
        JSON.stringify(catalog.profiles[baseProfile]) !== JSON.stringify(exported) ? baseProfile + '/' + packageName : baseProfile
      if (Object.hasOwn(catalog.profiles, profile)) assert.deepEqual(catalog.profiles[profile], exported, name)
      else catalog.profiles[profile] = exported
      const [source, enableRegister, enableBit, macro] = clocks[name]
      const rcc = source === null
        ? { source: peripheralBusSources[name] ?? 'PCLK1', sourceScope: 'bus' }
        : { source }
      if (timerSources[name]) rcc.source = timerSources[name]
      if (ipType === 'ADC') rcc.source = 'ADC'
      if (enableRegister !== undefined) {
        const halEnable = '__HAL_RCC_' + macro + '_CLK_ENABLE'
        Object.assign(rcc, { enableRegister, enableBit, halEnable })
      }
      instances[name] = { ipType, profile, rcc }
    }
  }
  return instances
}

module.exports = { additionalInstances, peripheralBusSources, exportProfile }
