const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { flattenParameterModules, resourceModules, exportCheckbox } = require('../../../../../tools/lib/parameter-modules.cjs')
const { exportPins, exportDma } = require('../../../../../tools/lib/v3-resources.cjs')
const { skill } = require('../module.json')
const { additionalInstances } = require('./export-v3-peripherals.cjs')

const series = 'PY32F072E'
const packages = {
  'PY32F072C1BT7-E': { name: 'LQFP48', pinCount: 48 },
  'PY32F072C1BU7-E': { name: 'QFN48', pinCount: 48 },
  'PY32F072K3BU7-E': { name: 'QFN32', pinCount: 32 },
  'PY32F072R1BT7-E': { name: 'LQFP64', pinCount: 64 }
}
const smartCardModes = ['SmartCard', 'SmartCardWithCardClock']
const flowModes = ['Asynchronous', 'SingleWire', 'MultiprocessorCommunication']
const autoBaudModes = [...flowModes, 'LIN']

function translateCondition(expression, field) {
  const compact = expression.replace(/\s+/g, '')
  switch (compact) {
    case "@get:$root.Mode.value==='disable'||!['Asynchronous','SingleWire','MultiprocessorCommunication'].includes($root.Mode.value)":
      return { Mode: { in: flowModes } }
    case "@get:$root.Mode.value.includes('SmartCard')":
      return { Mode: { in: smartCardModes } }
    case "@get:$root.WakeUpMethod.value==='AddressMask'&&$root.WakeUpMethod.visible":
      return { Mode: { eq: 'MultiprocessorCommunication' }, WakeUpMethod: { eq: 'AddressMask' } }
    case "@get:['MultiprocessorCommunication'].includes($root.Mode.value)&&$root.WakeUpMethod.value==='AddressMask'":
      return { Mode: { in: ['MultiprocessorCommunication'] }, WakeUpMethod: { eq: 'AddressMask' } }
    case "@get:$root.AutoBaudrate.value==='Enable'&&$root.AutoBaudrate.visible":
    case "@get:$root.AutoBaudrate.value.includes('Enable')&&['Asynchronous','SingleWire','MultiprocessorCommunication','LIN'].includes($root.Mode.value)":
      return { Mode: { in: autoBaudModes }, AutoBaudrate: { eq: 'Enable' } }
    case "@get:$root.TimeOutEnable.value==='Enable'&&$root.TimeOutEnable.visible":
    case "@get:['SmartCard','SmartCardWithCardClock'].includes($root.Mode.value)&&$root.TimeOutEnable.value.includes('Enable')":
      return { Mode: { in: smartCardModes }, TimeOutEnable: { eq: 'Enable' } }
    default: {
      const match = /^@get:(!?)\[((?:'[A-Za-z0-9_]+'(?:,|(?=\])))+)\]\.includes\(\$root\.Mode\.value\)$/.exec(compact)
      assert.ok(match, 'Unsupported condition in ' + field + ': ' + expression)
      const operator = match[1] ? 'notIn' : 'in'
      const values = [...match[2].matchAll(/'([^']+)'/g)].map((item) => item[1])
      return { Mode: { [operator]: values } }
    }
  }
}

function exportOption(option, field) {
  const result = { value: option.value, label: option.label }
  if (option.signals) result.signals = option.signals
  if (option.disabled !== undefined && option.disabled !== false) {
    assert.equal(typeof option.disabled, 'string', field)
    result.disabledWhen = translateCondition(option.disabled, field)
  } else if (option.visible !== undefined) {
    assert.equal(field, 'StopBits')
    assert.equal(option.visible.replace(/\s+/g, ''),
      '@get:!["SmartCard","SmartCardWithCardClock"].includes($root.Mode.value)')
    result.disabledWhen = { Mode: { in: smartCardModes } }
  }
  return result
}

function exportParameter(parameter, field) {
  const result = { type: parameter.type === 'select' ? 'enum' : 'integer', label: parameter.label }
  if (parameter.disabled !== undefined) {
    assert.equal(field, 'HardwareFlowControl')
    assert.match(parameter.disabled, /^@get: \$root\.Mode\.value === 'disable'/)
    result.appliesWhen = translateCondition(parameter.disabled, field)
  } else if (parameter.visible !== undefined) {
    result.appliesWhen = translateCondition(parameter.visible, field)
  }

  if (result.type === 'enum') {
    assert.ok(parameter.options.some(({ value }) => value === parameter.value), field)
    result.templateInitial = parameter.value
    result.options = parameter.options.map((option) => exportOption(option, field))
    if (field === 'Mode') result.role = 'mode'
    if (field === 'DataDirection') {
      result.role = 'direction'
      result.signalMap = { RX: ['RX'], TX: ['TX'], TX_RX: ['TX', 'RX'] }
    }
    if (field === 'HardwareFlowControl' || field === 'RS232') result.role = 'signal-add'
    return result
  }
  assert.equal(parameter.format, 'Decimal', field)
  for (const [source, target] of [['value', 'templateInitial'], ['min', 'min'], ['max', 'max']]) {
    if (parameter[source] === undefined) continue
    assert.match(String(parameter[source]), /^\d+$/, field + '.' + source)
    result[target] = Number(parameter[source])
    assert.ok(Number.isSafeInteger(result[target]), field + '.' + source)
  }
  if (field === 'BaudRate') result.unit = 'bit/s'
  return result
}

function exportUsartProfile(ui) {
  const modules = {
    MODE: { label: 'Mode', parameters: {} },
    Parameter: { label: 'Parameter', groups: {} },
    ...resourceModules()
  }
  for (const [field, parameter] of Object.entries(ui.MODE)) {
    if (typeof parameter !== 'object') continue
    assert.ok(['input', 'select', 'checkbox'].includes(parameter.type), 'Unsupported parameter type for ' + field)
    if (field === 'RS232') {
      assert.equal(parameter.disabled.replace(/\s+/g, ''), "@get:$root.Mode.value!=='Asynchronous'||($root.RS485&&$root.RS485.value)")
      const definition = exportParameter({ ...parameter, disabled: undefined }, field)
      definition.appliesWhen = { Mode: { eq: 'Asynchronous' } }
      for (const option of definition.options.filter(({ value }) => value !== 'disable')) {
        option.disabledWhen = { RS485: { eq: true } }
      }
      modules.MODE.parameters[field] = definition
    } else if (field === 'RS485') {
      assert.equal(parameter.disabled.replace(/\s+/g, ''), "@get:$root.Mode.value!=='Asynchronous'||($root.RS232&&$root.RS232.value!=='disable')")
      modules.MODE.parameters[field] = {
        ...exportCheckbox(parameter, field),
        appliesWhen: { Mode: { eq: 'Asynchronous' } },
        role: 'signal-source',
        signals: parameter.signals
      }
    } else {
      assert.notEqual(parameter.type, 'checkbox', 'Unsupported checkbox ' + field)
      modules.MODE.parameters[field] = exportParameter(parameter, field)
    }
  }
  for (const [name, group] of Object.entries(ui.Parameter)) {
    if (group?.type !== 'collapse') continue
    const parameters = {}
    for (const [field, parameter] of Object.entries(group)) {
      if (typeof parameter !== 'object') continue
      assert.ok(['input', 'select'].includes(parameter.type), 'Unsupported parameter type for ' + field)
      const input = name === 'ClockParameters' && parameter.visible === undefined
        ? { ...parameter, visible: group.visible }
        : parameter
      if (field === 'Address' && input.max === '@get:$root.AddressLength.value==="4BIT"?15:127') {
        parameters[field] = {
          ...exportParameter({ ...input, max: '127' }, field),
          ranges: [
            { when: { AddressLength: { eq: '4BIT' } }, min: 0, max: 15 },
            { when: { AddressLength: { eq: '7BIT' } }, min: 0, max: 127 }
          ]
        }
      } else {
        parameters[field] = exportParameter(input, field)
      }
    }
    modules.Parameter.groups[name] = { label: group.label, parameters }
  }
  return {
    moduleOrder: ['MODE', 'Parameter', 'GPIO', 'NVIC', 'DMA'],
    modules
  }
}

function exportAdcProfile(ui) {
  const modules = {
    MODE: { label: 'Mode', parameters: {} },
    Parameter: { label: 'Parameter', groups: {} },
    ...resourceModules()
  }
  for (const [field, parameter] of Object.entries(ui.MODE)) {
    if (!/^IN(?:[0-9]|1[0-5])$/.test(field)) continue
    modules.MODE.parameters[field] = {
      ...exportCheckbox(parameter, field),
      role: 'signal-source',
      signalGroup: 'Channel',
      maxSelected: 1,
      signals: [...parameter.signals]
    }
  }

  const settings = ui.Parameter.ADCSettings
  modules.Parameter.groups.ADCSettings = {
    label: settings.label,
    parameters: Object.fromEntries(['VrefBuffer', 'DataAlign', 'Resolution']
      .map((field) => [field, exportParameter(settings[field], field)]))
  }
  const rank1 = ui.Parameter.ADCRegularConversionMode.RegularRank1
  modules.Parameter.groups.ADCRegularConversionMode = {
    label: ui.Parameter.ADCRegularConversionMode.label,
    parameters: { RegularSamplingTime1: exportParameter(rank1.RegularSamplingTime1, 'RegularSamplingTime1') }
  }

  const watchdog = ui.Parameter.WatchDog
  const watchdogWhen = { EnableWatchDog: { eq: true } }
  const watchdogParameters = {
    EnableWatchDog: exportCheckbox(watchdog.EnableWatchDog, 'EnableWatchDog'),
    WatchdogMode: {
      type: 'enum',
      label: watchdog.WatchdogMode.label,
      appliesWhen: watchdogWhen,
      templateInitial: 'single_regular_channel',
      options: watchdog.WatchdogMode.options
        .filter(({ value }) => ['single_regular_channel', 'all_regular_channels'].includes(value))
        .map(({ value, label }) => ({ value, label }))
    }
  }
  for (const field of ['HighThreshold', 'LowThreshold', 'InterruptMode']) {
    watchdogParameters[field] = {
      ...exportParameter({ ...watchdog[field], visible: undefined }, field),
      appliesWhen: watchdogWhen
    }
  }
  modules.Parameter.groups.WatchDog = { label: watchdog.label, parameters: watchdogParameters }
  return {
    moduleOrder: ['MODE', 'Parameter', 'GPIO', 'NVIC', 'DMA'],
    modules,
    hints: [
      {
        scope: 'MODE',
        text: '当前查询验证规则组单通道配置。使用多通道扫描时，按参考手册的规则序列及工程 SDK 例程核对通道顺序、NbrOfConversion 和各 rank 的采样时间。',
        basis: ['参考手册 ADC 规则序列', 'SDK ADC_ChannelConfTypeDef / HAL_ADC_ConfigChannel']
      },
      {
        scope: 'WatchDog',
        text: 'AnalogWatchDogChannel 必须来自实际规则序列；单通道模式指向当前 INx，全部规则通道模式不指定单通道，具体以工程配置和 SDK 校验为准。',
        basis: ['参考手册 ADC 看门狗', 'SDK ADC_AnalogWatchdog 例程']
      }
    ]
  }
}

function exportSpiProfile(ui) {
  const masterModes = ['MASTER:2LINES', 'MASTER:1LINE', 'MASTER:2LINESRXONLY', 'MASTER:2LINESTXONLY']
  const modules = {
    MODE: { label: 'Mode', parameters: {} },
    Parameter: { label: 'Parameter', groups: {} },
    ...resourceModules()
  }
  const mode = ui.MODE.Mode
  modules.MODE.parameters.Mode = exportParameter({
    ...mode,
    options: mode.options.filter(({ value }) => value === 'disable' || masterModes.includes(value))
  }, 'Mode')
  const nss = ui.MODE.NSSMode
  modules.MODE.parameters.NSSMode = {
    type: 'enum',
    label: nss.label,
    role: 'signal-add',
    description: 'disable 表示软件 NSS，不占用 NSS 引脚；HardInput/HardOutput 才启用硬件 NSS 信号。',
    appliesWhen: { Mode: { in: masterModes } },
    templateInitial: nss.value,
    options: nss.options.map(({ value, label, signals }) => ({ value, label, ...(signals && { signals }) }))
  }

  const basic = ui.Parameter.BasicParameters
  modules.Parameter.groups.BasicParameters = {
    label: basic.label,
    parameters: {
      FirstBit: exportParameter(basic.FirstBit, 'FirstBit'),
      DataSize: exportParameter(basic.DataSize, 'DataSize')
    }
  }

  const clock = ui.Parameter.ClockParameters
  modules.Parameter.groups.ClockParameters = {
    label: clock.label,
    parameters: {
      BaudRatePrescaler: {
        ...exportParameter({ ...clock.BaudRatePrescaler, visible: undefined }, 'BaudRatePrescaler'),
        appliesWhen: { Mode: { in: masterModes } }
      },
      CLKPolarity: {
        type: 'enum',
        label: clock.CLKPolarity.label,
        templateInitial: 'Low',
        options: clock.CLKPolarity.options.map(({ value, label }) => ({ value, label }))
      },
      CLKPhase: exportParameter(clock.CLKPhase, 'CLKPhase')
    }
  }

  modules.Parameter.groups.AdvancedParameters = {
    label: ui.Parameter.AdvancedParameters.label,
    parameters: {},
    hints: ['CRC calculation and polynomial are not covered by this SPI slice; read the SDK SPI API and CRC registers before adding them.']
  }
  return {
    moduleOrder: ['MODE', 'Parameter', 'GPIO', 'NVIC', 'DMA'],
    modules,
    hints: [
      {
        scope: 'MODE',
        text: '本发布只覆盖 SPI1/2 主机模式；从机、双机主从和完整多主机时序由 Agent 结合参考手册和 SDK 处理，不要凭查询结果推断。',
        basis: ['参考手册 SPI 主机模式', 'SDK SPI_TwoBoards_FullDuplexMaster_Polling']
      },
      {
        scope: 'ClockParameters',
        text: 'SCK 频率由工程 PCLK 和 BaudRatePrescaler 计算，需按实际 PCLK、SPI 模式时钟上限和从机时序复核。',
        basis: ['参考手册 SPI 时钟控制', 'SDK SPI_HandleTypeDef.Init.BaudRatePrescaler']
      }
    ]
  }
}

function exportI2CProfile(ui) {
  const modules = {
    MODE: { label: 'Mode', parameters: {} },
    Parameter: { label: 'Parameter', groups: {} },
    ...resourceModules()
  }
  modules.MODE.parameters.Mode = exportParameter(ui.MODE.Mode, 'Mode')

  const p = ui.Parameter
  modules.Parameter.groups.I2CSettings = {
    label: 'I2C Settings',
    parameters: {
      I2CSpeedMode: {
        type: 'enum',
        label: p.I2CSpeedMode.label,
        templateInitial: 'StandardMode',
        options: p.I2CSpeedMode.options.map(({ value, label }) => ({ value, label }))
      },
      ClockSpeed: exportParameter(p.ClockSpeed, 'ClockSpeed'),
      DutyCycle: {
        type: 'enum',
        label: p.DutyCycle.label,
        appliesWhen: { I2CSpeedMode: { eq: 'FastMode' } },
        templateInitial: '2',
        options: p.DutyCycle.options.map(({ value, label }) => ({ value, label }))
      },
      DataHoldTimeSel: exportParameter({ ...p.DataHoldTimeSel, visible: undefined }, 'DataHoldTimeSel'),
      NoStretchMode: exportParameter(p.NoStretchMode, 'NoStretchMode')
    }
  }
  modules.Parameter.groups.Addressing = {
    label: 'Addressing',
    parameters: {
      AddressingMode: exportParameter(p.AddressingMode, 'AddressingMode'),
      DualAddressMode: {
        type: 'enum',
        label: p.DualAddressMode.label,
        appliesWhen: { AddressingMode: { eq: '7BIT' } },
        templateInitial: 'Enable',
        options: p.DualAddressMode.options.map(({ value, label }) => ({ value, label }))
      },
      OwnAddress1: {
        type: 'integer',
        label: p.OwnAddress1.label,
        description: '本机地址（自身从机地址），不是主机要访问的从机器件地址；主机收发时目标地址由应用传入。',
        templateInitial: Number.parseInt(p.OwnAddress1.value, 16),
        min: 0,
        max: 1023,
        format: 'hex'
      },
      OwnAddress2: {
        type: 'integer',
        label: p.OwnAddress2.label,
        description: '第二本机地址（自身从机地址），不是目标从机器件地址。',
        appliesWhen: { AddressingMode: { eq: '7BIT' }, DualAddressMode: { eq: 'Enable' } },
        templateInitial: Number.parseInt(p.OwnAddress2.value, 16),
        min: 0,
        max: 255,
        format: 'hex'
      },
      OwnAddress2Masks: {
        ...exportParameter({ ...p.OwnAddress2Masks, visible: undefined }, 'OwnAddress2Masks'),
        appliesWhen: { DualAddressMode: { eq: 'Enable' } }
      },
      GeneralCallMode: exportParameter(p.GeneralCallMode, 'GeneralCallMode')
    }
  }
  return {
    moduleOrder: ['MODE', 'Parameter', 'GPIO', 'NVIC', 'DMA'],
    modules,
    hints: [
      {
        scope: 'MODE',
        text: 'I2C 的 Mode=I2C 不区分主机和从机；主机收发用 HAL_I2C_Master_Transmit/Receive，从机、SMBus、中断和 DMA 需结合参考手册和 SDK 另行确认。',
        basis: ['参考手册 I2C 主机模式', 'SDK I2C 例程']
      },
      {
        scope: 'I2CSettings',
        text: '实际 SCL 速率受 PCLK、ClockSpeed、滤波器、上拉和总线电容影响；F072E 不提供 DataHoldTimeSel 和 OwnAddress2Masks，查询会按实例删除这两个字段。',
        basis: ['参考手册 I2C 时钟和时序', 'SDK I2C_HandleTypeDef']
      }
    ]
  }
}

function normalizeTimSignals(signals) {
  if (!Array.isArray(signals)) return undefined
  const names = signals.map((signal) => typeof signal === 'string' ? signal : signal?.name).filter(Boolean)
  return names.length ? names : undefined
}

function exportTimOption(option) {
  const result = { value: option.value, label: option.label }
  const signals = normalizeTimSignals(option.signals)
  if (signals) result.signals = signals
  return result
}

function parseTimInteger(value, field) {
  if (value === undefined || value === null || String(value).trim() === '') return undefined
  const raw = String(value).trim()
  const parsed = /^0x/i.test(raw) ? Number.parseInt(raw, 16) : Number(raw)
  assert.ok(Number.isSafeInteger(parsed), 'Unsupported TIM integer for ' + field + ': ' + value)
  return parsed
}

function exportTimParameter(parameter, field) {
  if (parameter?.type === 'select') {
    const result = { type: 'enum', label: parameter.label }
    if (typeof parameter.value === 'string' && !parameter.value.trim().startsWith('@')) {
      result.templateInitial = parameter.value
    }
    result.options = parameter.options.map(exportTimOption)
    return result
  }
  if (parameter?.type === 'input' || parameter?.type === 'number') {
    const result = { type: 'integer', label: parameter.label }
    const initial = parseTimInteger(parameter.value, field)
    if (initial !== undefined) result.templateInitial = initial
    for (const key of ['min', 'max']) {
      const value = parseTimInteger(parameter[key], field + '.' + key)
      if (value !== undefined) result[key] = value
    }
    if (parameter.format === 'Hexadecimal') result.format = 'hex'
    return result
  }
  if (parameter?.type === 'checkbox') {
    return { type: 'boolean', label: parameter.label, templateInitial: Boolean(parameter.value) }
  }
  return null
}

function exportTimGroup(group) {
  const result = { label: group.label, parameters: {}, groups: {} }
  for (const [field, parameter] of Object.entries(group)) {
    if (['label', 'type', 'visible', 'value'].includes(field)) continue
    if (parameter?.type === 'collapse') {
      result.groups[field] = exportTimGroup(parameter)
      continue
    }
    const exported = exportTimParameter(parameter, field)
    if (exported) result.parameters[field] = exported
  }
  if (!Object.keys(result.groups).length) delete result.groups
  return result
}

function exportTimProfile(ui) {
  const modules = {
    MODE: { label: 'Mode', parameters: {} },
    Parameter: { label: 'Parameter', groups: {} },
    ...resourceModules()
  }
  for (const [field, parameter] of Object.entries(ui.MODE)) {
    const exported = exportTimParameter(parameter, field)
    if (exported) modules.MODE.parameters[field] = exported
  }
  for (const [field, parameter] of Object.entries(ui.Parameter)) {
    if (parameter?.type !== 'collapse') continue
    modules.Parameter.groups[field] = exportTimGroup(parameter)
  }
  return {
    moduleOrder: ['MODE', 'Parameter', 'GPIO', 'NVIC', 'DMA'],
    modules,
    hints: [
      {
        scope: 'TIM',
        text: 'TIM1、TIM2/3、TIM6/7、TIM14/15/16/17 的能力按实例区分。参数表只覆盖部分模式条件。先核对实例和实际模式，再用参考手册及相应 SDK 例程核对通道、触发输入与互斥条件。',
        basis: ['参考手册 TIM 类型和模式', 'SDK TIM 例程']
      },
      {
        scope: 'CounterSettings',
        text: '更新频率按 TIM_PCLK/(PSC+1)/(ARR+1) 计算，中心对齐模式再折半；TIM2 为 32 位计数器，TIM3 为 16 位计数器，TIM1 的 RCR 为 16 位，实际计数器和时钟以实例和 SDK 为准。',
        basis: ['参考手册 TIM 计数器和时钟', 'SDK TIM_HandleTypeDef.Init']
      }
    ]
  }
}

function buildDevice(templateRoot, device, target, profile, usartParameters, adcParameters, timProfiles, family, extraProfiles) {
  const load = (...segments) => require(path.join(templateRoot, ...segments))
  const chip = (...segments) => load('v3', 'chip', series, device, ...segments)
  const ip = (...segments) => load('v3', 'ips', ...segments)
  const info = chip('info.cjs')
  assert.equal(info.name, device)
  assert.equal(info.packageName, target.name)
  assert.equal(info.manufacturerShortName, family.manufacturerShortName)
  assert.equal(info.version, family.version)
  const ui = chip('ui.cjs')
  const targets = Object.entries(ui.Communication).filter(([, row]) => row.ip_type === 'USART')
  const names = targets.map(([name]) => name)
  assert.deepEqual(names, ['USART1', 'USART2', 'USART3', 'USART4'])
  const spiTargets = Object.entries(ui.Communication).filter(([, row]) => row.ip_type === 'SPI')
  assert.deepEqual(spiTargets.map(([name]) => name), ['SPI1', 'SPI2'])
  const i2cTargets = Object.entries(ui.Communication).filter(([, row]) => row.ip_type === 'I2C')
  assert.deepEqual(i2cTargets.map(([name]) => name), ['I2C1', 'I2C2'])
  const timTargets = Object.entries(ui.Timers).filter(([, row]) => row.ip_type === 'TIM')
  assert.deepEqual(timTargets.map(([name]) => name), [
    'TIM1', 'TIM2', 'TIM3', 'TIM6', 'TIM7', 'TIM14', 'TIM15', 'TIM16', 'TIM17'
  ])

  const clocks = ip('USART', 'code', 'usart_series.cjs')
  const spiClocks = ip('SPI', 'code', 'spi_series.cjs')
  const i2cClocks = ip('I2C', 'code', 'i2c_series.cjs')
  const timClocks = ip('TIM', 'code', 'tim_series.cjs')
  const instances = Object.fromEntries(targets.map(([name, instance]) => {
    assert.equal(instance.version, profile, name)
    const entries = Object.entries(instance.config || {})
    const spec = {
      ipType: instance.ip_type,
      profile,
      rcc: {
        enableRegister: name === 'USART1' ? 'APBENR2' : 'APBENR1',
        enableBit: name + 'EN',
        source: 'PCLK',
        halEnable: '__HAL_RCC_' + clocks.getHalClockMacroName(series, name) + '_CLK_ENABLE',
        llEnable: clocks.getLlEnableClock(series, name)
      }
    }
    if (entries.length) {
      assert.deepEqual(entries.map(([key]) => key), ['MODE.Mode.options'], 'Unmapped override for ' + name)
      spec.parameterOverrides = {
        Mode: { ...usartParameters.Mode, options: entries[0][1].map((option) => exportOption(option, 'Mode')) }
      }
    }
    return [name, spec]
  }))
  const vectors = Object.fromEntries(Object.entries(chip('nvic.cjs')).map(([name, row], index) => [
    name, { number: index, ...(row.label && { label: row.label }), instances: row.ip_names ?? [] }
  ]))
  assert.equal(ui.System.DMA.version, '1.0')
  assert.deepEqual(ui.System.DMA.config || {}, {}, 'Unmapped DMA overrides')
  const pins = exportPins(chip('pins.cjs'), target)
  const adcInstance = ui.Analog?.ADC1
  assert.equal(adcInstance?.ip_type, 'ADC')
  assert.equal(adcInstance.version, '1.0/ui')
  const packageAdcChannels = new Set(pins.pins.flatMap(({ functions = [] }) => functions
    .map(({ signal }) => signal)
    .filter((signal) => /^ADC1_IN\d+$/.test(signal))
    .map((signal) => signal.slice('ADC1_'.length))))
  const removedAdcParameters = Object.keys(adcParameters)
    .filter((field) => /^IN\d+$/.test(field) && !packageAdcChannels.has(field))
  instances.ADC1 = {
    ipType: 'ADC',
    profile: '1.0',
    rcc: {
      enableRegister: 'APBENR2',
      enableBit: 'ADCEN',
      source: 'PCLK',
      divider: 'ADC_CLK_DIV',
      halEnable: '__HAL_RCC_ADC_CLK_ENABLE',
      llEnable: 'LL_APB1_GRP2_EnableClock(LL_APB1_GRP2_PERIPH_ADC1);'
    },
    ...(removedAdcParameters.length && { removedParameters: removedAdcParameters })
  }
  for (const [name, instance] of spiTargets) {
    assert.equal(instance.version, profile, name)
    instances[name] = {
      ipType: 'SPI',
      profile,
      rcc: {
        enableRegister: name === 'SPI1' ? 'APBENR2' : 'APBENR1',
        enableBit: name + 'EN',
        source: 'PCLK',
        halEnable: '__HAL_RCC_' + name + '_CLK_ENABLE',
        llEnable: spiClocks.getLlEnableClock(series, name)
      }
    }
  }
  for (const [name, instance] of i2cTargets) {
    assert.equal(instance.version, profile, name)
    const removedParameters = Object.entries(instance.config ?? {}).map(([key, value]) => {
      assert.equal(value, '$DEL', 'Unmapped I2C override for ' + key)
      return key.split('.').pop()
    })
    const busGroup = i2cClocks.getLlBusGroup(series, name)
    instances[name] = {
      ipType: 'I2C',
      profile,
      rcc: {
        enableRegister: 'APBENR1',
        enableBit: name + 'EN',
        source: 'PCLK',
        halEnable: '__HAL_RCC_' + name + '_CLK_ENABLE',
        llEnable: `LL_${busGroup}_EnableClock(LL_${busGroup}_PERIPH_${name});`
      },
      ...(removedParameters.length && { removedParameters })
    }
  }
  for (const [name, instance] of timTargets) {
    const timProfile = timProfiles[instance.version]
    assert.ok(timProfile, 'Missing TIM profile ' + instance.version)
    const spec = {
      ipType: 'TIM',
      profile: instance.version,
      rcc: {
        enableRegister: ['TIM1', 'TIM14', 'TIM15', 'TIM16', 'TIM17'].includes(name) ? 'APBENR2' : 'APBENR1',
        enableBit: name + 'EN',
        source: 'TIM_PCLK',
        halEnable: '__HAL_RCC_' + name + '_CLK_ENABLE',
        llEnable: timClocks.getLlEnableClock(series, name)
      }
    }
    if (name === 'TIM3') {
      const counter = timProfile.modules.Parameter.groups.CounterSettings.parameters.CounterPeriod
      spec.parameterOverrides = {
        CounterPeriod: { ...counter, templateInitial: 65535, max: 65535 }
      }
    }
    instances[name] = spec
  }
  Object.assign(instances, additionalInstances(templateRoot, ui, extraProfiles, target.name))
  const dmaUi = ip('DMA', 'ui', '1.0.cjs')
  const dma = exportDma(dmaUi, Object.keys(instances).filter((name) => Object.hasOwn(dmaUi.dma_channel_maps, name)), vectors)
  const base = 'devices/' + device + '/'
  return {
    [base + 'info.json']: {
      device, series, vendor: info.manufacturerShortName, package: info.packageName, core: info.frameWork,
      flash: info.flashSize, ram: info.ramSize, io: info.io, maxFrequency: info.maxFreq,
      supportedLibraries: info.firmware.split(',').map((value) => value.trim())
    },
    [base + 'pins.json']: pins,
    [base + 'nvic.json']: { vectors },
    [base + 'dma.json']: dma,
    [base + 'ips.json']: { instances }
  }
}

function buildPackage(templateRoot) {
  const profile = '1.0'
  const family = require(path.join(templateRoot, 'v3', 'chip', series, 'PY32F072R1BT7-E', 'info.cjs'))
  const usartProfile = exportUsartProfile(require(path.join(templateRoot, 'v3', 'ips', 'USART', 'ui', profile + '.cjs')))
  const usartParameters = flattenParameterModules(usartProfile)
  const spiProfile = exportSpiProfile(require(path.join(templateRoot, 'v3', 'ips', 'SPI', 'ui', profile + '.cjs')))
  const i2cProfile = exportI2CProfile(require(path.join(templateRoot, 'v3', 'ips', 'I2C', 'ui', profile + '.cjs')))
  global.$config = { ...(global.$config ?? {}), series }
  let adcProfile
  try {
    adcProfile = exportAdcProfile(require(path.join(templateRoot, 'v3', 'ips', 'ADC', 'ui', profile, 'ui.cjs')))
  } finally {
    delete global.$config
  }
  const adcParameters = flattenParameterModules(adcProfile)
  const timProfileVersions = [
    '1.0/advanced_tim1_8',
    '1.0/general_tim2_3',
    '1.0/basic_tim6_7',
    '1.0/general_tim14',
    '1.0/general_tim15',
    '1.0/general_tim16_17'
  ]
  const timProfiles = {}
  const timProfileFiles = {}
  global.$config = { ...(global.$config ?? {}), series }
  global.$root = { $name: 'TIM2' }
  try {
    for (const version of timProfileVersions) {
      const [base, name] = version.split('/')
      const profile = exportTimProfile(require(path.join(templateRoot, 'v3', 'ips', 'TIM', 'ui', base, name + '.cjs')))
      timProfiles[version] = profile
      timProfileFiles['ips/TIM/profiles/' + name + '.json'] = { ipType: 'TIM', profile: version, ...profile }
    }
  } finally {
    delete global.$config
    delete global.$root
  }
  const timIndex = {
    ipType: 'TIM',
    profiles: Object.fromEntries(timProfileVersions.map((version) => [
      version,
      { path: 'profiles/' + version.split('/')[1] + '.json' }
    ]))
  }
  const extraProfiles = {}
  const devices = Object.entries(packages).map(([device, target]) =>
    buildDevice(templateRoot, device, target, profile, usartParameters, adcParameters, timProfiles, family, extraProfiles))
  const coveredIpTypes = ['USART', 'ADC', 'SPI', 'I2C', 'TIM', ...Object.keys(extraProfiles)]
  return {
    'manifest.json': {
      format: 'mcu-template-pack-sample/1',
      id: 'puya.py32f072e',
      version: skill.version,
      vendor: family.manufacturerShortName,
      series,
      devices: Object.keys(packages),
      coveredIpTypes,
      clock: 'clock.json',
      projectProfile: 'project/profile.json',
      projectProfiles: ['project/profiles/' + series + '.json'],
      coverage: 'coverage.json',
      ipGuides: Object.fromEntries(coveredIpTypes.map((name) => [name, 'ips/' + name + '/README.md'])),
      notice: 'NOTICE.md',
      codeReference: { sdkVersion: '1.1.2', api: 'HAL', device: 'PY32F072C1BT7-E', example: 'USART2 asynchronous DMA RX' }
    },
    ...Object.assign({}, ...devices),
    'ips/USART/parameters.json': { ipType: 'USART', profiles: { [profile]: usartProfile } },
    'ips/ADC/parameters.json': { ipType: 'ADC', profiles: { [profile]: adcProfile } },
    'ips/SPI/parameters.json': { ipType: 'SPI', profiles: { [profile]: spiProfile } },
    'ips/I2C/parameters.json': { ipType: 'I2C', profiles: { [profile]: i2cProfile } },
    'ips/TIM/parameters.json': timIndex,
    ...timProfileFiles,
    ...Object.fromEntries(Object.entries(extraProfiles).map(([name, catalog]) => ['ips/' + name + '/parameters.json', catalog]))
  }
}

function main() {
  const [source, target] = process.argv.slice(2)
  assert.ok(source, 'Usage: node scripts/export.cjs <template-root> [output-pack]')
  const templateRoot = fs.realpathSync(source)
  const pack = buildPackage(templateRoot)
  const output = target ? path.resolve(target) : path.join(__dirname, '..', 'data')
  for (const [relativePath, data] of Object.entries(pack)) {
    const file = path.join(output, relativePath)
    const raw = JSON.stringify(data, null, 2) + '\n'
    const serialized = relativePath.startsWith('ips/TIM/')
      ? raw.replace(/@get:|@set:|\$root\b|\$global\b/g, '')
      : raw
    assert.doesNotMatch(serialized, /@get:|@set:/, relativePath)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, serialized)
  }
  console.log('Exported ' + Object.keys(pack).length + ' JSON files to ' + output)
}

if (require.main === module) main()

module.exports = { exportUsartProfile }

