'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { peripheralBusSources } = require('./export-v3-peripherals.cjs')

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const source = path.join(__dirname, '..')
const moduleJson = readJson(path.join(source, 'module.json'))

function argOf(name, fallback) {
  const index = process.argv.indexOf(name)
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback
}

const rawRoot = process.env.RAW_ROOT
const v3Root = argOf('--template-root', process.env.V3_ROOT)
if (!v3Root) throw new Error('--template-root or V3_ROOT is required')

const F072E = {
  series: 'PY32F072E',
  vendor: 'Puya',
  ui: path.join(v3Root, 'v3', 'ips', '_CLOCK', 'ui', 'F072E', 'ui.cjs'),
  core: true,
  source: '参考手册图 8-1（PDF 第 73 页）、RCC 寄存器编码与 X6 时钟画布',
  sources: ['HSI_CLK', 'HSE_CLK', 'LSI_CLK', 'LSE_CLK', 'HSI10M_CLK'],
  multipliers: ['PLL_CLK_MUL'],
  fixedHz: {},
  fixedFactors: { HSE_DIV_128: 128 },
  timerDivs: { TIM_CLK_DIV: { id: 'TIM_DIV', control: 'APB_DIV', inid: 'PCLK_CLK' } },
  rename: {
    HSI_CLK: 'HSI_SRC',
    HSE_CLK: 'HSE_SRC',
    LSI_CLK: 'LSI_SRC',
    LSE_CLK: 'LSE_SRC',
    HSI10M_CLK: 'HSI10M_SRC',
    SYS_CLK_SEL: 'SYSCLK_SEL',
    PLL_CLK_SEL: 'PLL_SRC_SEL',
    PLL_CLK_MUL: 'PLL_MUL',
    MCO_CLK_SEL: 'MCO_SEL',
    MCO_CLK_DIV: 'MCO_DIV',
    HSE_DIV_128: 'HSE_128_DIV',
    RTC_CLK_SEL: 'RTC_SEL',
    LSC_CLK_SEL: 'LSC_SEL',
    LPTIM_CLK_SEL: 'LPTIM_SEL',
    PVD_CLK_SEL: 'PVD_SEL',
    COMP1_CLK_SEL: 'COMP1_SEL',
    COMP2_CLK_SEL: 'COMP2_SEL',
    COMP3_CLK_SEL: 'COMP3_SEL',
    CAN_CLK_SEL: 'CAN_SEL',
    TIM_CLK_DIV: 'TIM_DIV',
    TIM_CLK: 'TIM_PCLK_CLK',
    ADC_CLK_DIV: 'ADC_DIV',
    APB_CLK: 'PCLK_CLK',
    FCLK: 'FCLK_CLK',
    SYSTICK: 'SYSTICK_CLK'
  },
  labels: {
    SYS_CLK_SEL: 'SW',
    PLL_CLK_SEL: 'PLLSRC',
    PLL_CLK_MUL: 'PLL',
    MCO_CLK_SEL: 'MCO',
    MCO_CLK_DIV: 'MCO PRESC',
    RTC_CLK_SEL: 'RTCSEL',
    LSC_CLK_SEL: 'LSCOSEL',
    LPTIM_CLK_SEL: 'LPTIMSEL',
    PVD_CLK_SEL: 'PVDSEL',
    COMP1_CLK_SEL: 'COMP1SEL',
    COMP2_CLK_SEL: 'COMP2SEL',
    COMP3_CLK_SEL: 'COMP3SEL',
    CAN_CLK_SEL: 'CANSEL',
    ADC_CLK_DIV: 'ADC PRESC',
    HSE_DIV_128: 'HSE/128',
    APB_CLK: 'PCLK',
    TIM_CLK_DIV: 'TIM PCLK',
    TIM_CLK: 'TIM PCLK'
  },
  fields: {
    HSI_CLK: 'RCC_ICSCR.HSI_FS',
    SYS_CLK_SEL: 'RCC_CFGR.SW',
    PLL_CLK_SEL: 'RCC_PLLCFGR.PLLSRC',
    PLL_CLK_MUL: 'RCC_PLLCFGR.PLLMUL',
    AHB_DIV: 'RCC_CFGR.HPRE',
    APB_DIV: 'RCC_CFGR.PPRE',
    MCO_CLK_SEL: 'RCC_CFGR.MCOSEL',
    MCO_CLK_DIV: 'RCC_CFGR.MCOPRE',
    ADC_CLK_DIV: 'RCC_CR.ADC_DIV',
    RTC_CLK_SEL: 'RCC_BDCR.RTCSEL',
    LSC_CLK_SEL: 'RCC_BDCR.LSCOSEL',
    LPTIM_CLK_SEL: 'RCC_CCIPR.LPTIMSEL',
    PVD_CLK_SEL: 'RCC_CCIPR.PVDSEL',
    COMP1_CLK_SEL: 'RCC_CCIPR.COMP1SEL',
    COMP2_CLK_SEL: 'RCC_CCIPR.COMP2SEL',
    COMP3_CLK_SEL: 'RCC_CCIPR.COMP3SEL',
    CAN_CLK_SEL: 'RCC_CCIPR.CANSEL'
  },
  coreNode: {
    HSI_CLK: 'HSI',
    HSE_CLK: 'HSE',
    LSI_CLK: 'LSI',
    LSE_CLK: 'LSE',
    HSI10M_CLK: 'HSI10M',
    SYS_CLK_SEL: 'SYSCLK',
    PLL_CLK_SEL: 'PLL',
    PLL_CLK_MUL: 'PLL',
    AHB_DIV: 'HCLK',
    APB_DIV: 'PCLK',
    TIM_CLK_DIV: 'TIM_PCLK',
    ADC_CLK_DIV: 'ADC',
    MCO_CLK_SEL: 'MCO',
    MCO_CLK_DIV: 'MCO',
    HSE_DIV_128: 'HSE_DIV128',
    RTC_CLK_SEL: 'RTC',
    LSC_CLK_SEL: 'LSC',
    LPTIM_CLK_SEL: 'LPTIM1',
    PVD_CLK_SEL: 'PVD',
    COMP1_CLK_SEL: 'COMP1',
    COMP2_CLK_SEL: 'COMP2',
    COMP3_CLK_SEL: 'COMP3',
    CAN_CLK_SEL: 'CAN'
  },
  rewire: {
    AHB_DIV: 'SYSCLK_CLK',
    APB_DIV: 'HCLK_CLK',
    TIM_CLK_DIV: 'PCLK_CLK',
    ADC_CLK_DIV: 'PCLK_CLK',
    DMA_CLK: 'HCLK_CLK',
    FCLK: 'HCLK_CLK',
    SYSTICK: 'HCLK_CLK',
    PWR_CLK: 'SYSCLK_CLK'
  },
  synthetic: [
    { id: 'SYSCLK_CLK', kind: 'output', label: 'SYSCLK', inid: 'SYSCLK_SEL', limits: { maxHz: 72000000 } },
    { id: 'HCLK_CLK', kind: 'output', label: 'HCLK', inid: 'AHB_DIV' }
  ],
  extraOutputs: {
    SPI1: 'SPI1_CLK',
    SPI2: 'SPI2_CLK',
    I2C1: 'I2C1_CLK',
    I2C2: 'I2C2_CLK'
  },
  coreOutputs: true,
  usbConstraints: true,
  order: [
    'HSI_SRC', 'HSE_SRC', 'LSI_SRC', 'LSE_SRC', 'HSI10M_SRC',
    'PLL_SRC_SEL', 'PLL_MUL',
    'SYSCLK_SEL', 'SYSCLK_CLK',
    'AHB_DIV', 'HCLK_CLK',
    'APB_DIV', 'PCLK_CLK',
    'TIM_DIV', 'TIM_PCLK_CLK',
    'ADC_DIV', 'ADC_CLK',
    'MCO_SEL', 'MCO_DIV', 'MCO_CLK',
    'RTC_SEL', 'HSE_128_DIV', 'RTC_CLK',
    'LSC_SEL', 'LSC_CLK',
    'LPTIM_SEL', 'LPTIM_CLK',
    'PVD_SEL', 'PVD_CLK',
    'COMP1_SEL', 'COMP1_CLK',
    'COMP2_SEL', 'COMP2_CLK',
    'COMP3_SEL', 'COMP3_CLK',
    'CAN_SEL', 'CAN_CLK',
    'USB_CLK',
    'DMA_CLK', 'FCLK_CLK', 'SYSTICK_CLK', 'PWR_CLK', 'IWDG_CLK', 'LCD_CLK', 'RCC_CLK', 'FMC_CLK', 'I2S1_CLK', 'I2S2_CLK',
    'USART1_CLK', 'USART2_CLK', 'USART3_CLK', 'USART4_CLK',
    'SPI1_CLK', 'SPI2_CLK', 'I2C1_CLK', 'I2C2_CLK',
    'TIM1_CLK', 'TIM2_CLK', 'TIM3_CLK', 'TIM6_CLK', 'TIM7_CLK', 'TIM14_CLK', 'TIM15_CLK', 'TIM16_CLK', 'TIM17_CLK'
  ]
}

const F403 = {
  series: 'PY32F403',
  vendor: 'Puya',
  ui: path.join(v3Root, 'v3', 'ips', '_CLOCK', 'ui', 'F403', 'ui.cjs'),
  core: false,
  source: 'X6 时钟画布 F403',
  sources: ['HSI_CLK', 'HSE_CLK', 'LSI_CLK', 'LSE_CLK', 'LSI10M_CLK', 'HSI48M_CLK'],
  multipliers: ['PLL_CLK_MUL'],
  fixedHz: { LSI_CLK: 32768, LSE_CLK: 32768, LSI10M_CLK: 10000000, HSI48M_CLK: 48000000 },
  fixedFactors: { HSE_DIV_128: 128 },
  timerDivs: {
    APB1_TIM_CLK_DIV: { id: 'APB1_TIM_DIV', control: 'APB1_DIV', inid: 'PCLK1_CLK' },
    APB2_TIM_CLK_DIV: { id: 'APB2_TIM_DIV', control: 'APB2_DIV', inid: 'PCLK2_CLK' }
  },
  rename: {
    HSI_CLK: 'HSI_SRC',
    HSE_CLK: 'HSE_SRC',
    LSI_CLK: 'LSI_SRC',
    LSE_CLK: 'LSE_SRC',
    LSI10M_CLK: 'HSI10M_SRC',
    HSI48M_CLK: 'HSI48M_SRC',
    SYS_CLK_SEL: 'SYSCLK_SEL',
    PLL_CLK_SEL: 'PLL_SRC_SEL',
    PLL_CLK_MUL: 'PLL_MUL',
    PLLXTPRE: 'PLL_XTPRE_SEL',
    MCO_CLK_SEL: 'MCO_SEL',
    MCO_CLK_DIV: 'MCO_DIV',
    HSE_DIV_128: 'HSE_128_DIV',
    RTC_CLK_SEL: 'RTC_SEL',
    USB_CLK_SEL: 'USB_SEL',
    CAN_CLK_SEL: 'CAN_SEL',
    APB1_TIM_CLK_DIV: 'APB1_TIM_DIV',
    APB2_TIM_CLK_DIV: 'APB2_TIM_DIV',
    ADC_CLK_DIV: 'ADC_DIV',
    APB_CLK: 'PCLK1_CLK',
    APB2_CLK: 'PCLK2_CLK',
    FCLK: 'FCLK_CLK',
    SYSTICK: 'SYSTICK_CLK'
  },
  labels: {
    SYS_CLK_SEL: 'SW',
    PLL_CLK_SEL: 'PLLSRC',
    PLL_CLK_MUL: 'PLL',
    PLLXTPRE: 'PLLXTPRE',
    MCO_CLK_SEL: 'MCO',
    MCO_CLK_DIV: 'MCO PRESC',
    RTC_CLK_SEL: 'RTCSEL',
    USB_CLK_SEL: 'USBSEL',
    CAN_CLK_SEL: 'CANSEL',
    APB1_TIM_CLK_DIV: 'APB1 TIM DIV',
    APB2_TIM_CLK_DIV: 'APB2 TIM DIV',
    APB_CLK: 'PCLK1',
    APB2_CLK: 'PCLK2',
    LSI10M_CLK: 'HSI10M',
    HSI48M_CLK: 'HSI48M',
    PLL_USB_CLK_DIV: 'PLL USB DIV',
    PLL_CAN_CLK_DIV: 'PLL CAN DIV',
    I2S_CLK: 'I2S'
  },
  fields: {},
  coreNode: {},
  rewire: {
    AHB_DIV: 'SYSCLK_CLK',
    APB1_DIV: 'HCLK_CLK',
    APB2_DIV: 'HCLK_CLK',
    APB1_TIM_CLK_DIV: 'PCLK1_CLK',
    APB2_TIM_CLK_DIV: 'PCLK2_CLK',
    ADC_CLK_DIV: 'PCLK2_CLK',
    FCLK: 'HCLK_CLK',
    SDIO_CLK: 'HCLK_CLK'
  },
  synthetic: [
    { id: 'SYSCLK_CLK', kind: 'output', label: 'SYSCLK', inid: 'SYSCLK_SEL', limits: { maxHz: 72000000 } },
    { id: 'HCLK_CLK', kind: 'output', label: 'HCLK', inid: 'AHB_DIV' }
  ],
  extraOutputs: {},
  coreOutputs: false,
  usbConstraints: false,
  order: [
    'HSI_SRC', 'HSE_SRC', 'LSI_SRC', 'LSE_SRC', 'HSI10M_SRC', 'HSI48M_SRC',
    'PLL_SRC_SEL', 'PLL_XTPRE_SEL', 'PLL_MUL',
    'SYSCLK_SEL', 'SYSCLK_CLK',
    'AHB_DIV', 'HCLK_CLK',
    'APB1_DIV', 'PCLK1_CLK', 'APB2_DIV', 'PCLK2_CLK',
    'APB1_TIM_DIV', 'APB1_TIM_CLK', 'APB2_TIM_DIV', 'APB2_TIM_CLK',
    'ADC_DIV', 'ADC_CLK',
    'MCO_SEL', 'MCO_DIV', 'MCO_CLK',
    'RTC_SEL', 'HSE_128_DIV', 'RTC_CLK',
    'HSE_CLK_DIV',
    'USB_SEL', 'PLL_USB_CLK_DIV', 'USB_CLK',
    'CAN_SEL', 'PLL_CAN_CLK_DIV', 'CAN_CLK',
    'I2S_CLK', 'SDIO_CLK', 'FCLK_CLK', 'SYSTICK_DIV', 'SYSTICK_CLK', 'IWDG_CLK', 'RCC_CLK'
  ]
}

const series = argOf('--series', moduleJson.series)
const config = { F072E, PY32F072E: F072E, F403 }[series]
if (!config) {
  console.error(`Unsupported clock series: ${series}`)
  process.exit(1)
}
const corePath = argOf('--core', rawRoot ? path.join(rawRoot, 'system', 'core.json') : undefined)
if (config.core && !corePath) throw new Error('--core or RAW_ROOT is required for ' + series)
const outputPath = argOf('--output', series === moduleJson.series ? path.join(source, 'data', 'clock.json') : null)
if (!outputPath) {
  console.error(`--output is required for series ${series}`)
  process.exit(1)
}
const core = config.core ? readJson(corePath) : null
const rcc = core?.rcc
const ui = require(config.ui)

const mapId = (rawId) => config.rename[rawId] ?? rawId
const mapSource = (rawId) => {
  if (rawId === 'PWR_CLK' || rawId === 'SYS_CLK_SEL') return 'SYSCLK_CLK'
  return mapId(rawId)
}
const encodeBits = (field, value) => {
  const values = rcc?.fields?.[field]?.values
  if (!values) return undefined
  const entries = Object.entries(values)
  const match = entries.find(([, encoded]) => typeof encoded === 'number' && Number(encoded) === Number(value))
    ?? entries.find(([, encoded]) => typeof encoded === 'string' && encoded === value)
  return match === undefined ? undefined : Number(match[0])
}
const factorOf = (label) => {
  const text = String(label ?? '')
  const divider = /^\/(\d+(?:\.\d+)?)$/.exec(text)
  if (divider) return Number(divider[1])
  const multiplier = /^[x×](\d+)$/i.exec(text)
  if (multiplier) return Number(multiplier[1])
  return undefined
}
const optionOf = (rawId, data, option) => {
  if (data.type === 'mux') {
    const field = config.fields[rawId]
    const bit = option.bit ?? (field ? encodeBits(field, option.value) : undefined)
    return {
      value: option.value,
      label: option.label ?? String(option.value),
      source: mapSource(option.inid),
      ...(bit !== undefined && { bit })
    }
  }
  if (config.sources.includes(rawId)) {
    const hz = Number(option.value)
    const field = config.fields[rawId]
    const bit = field ? encodeBits(field, hz) : undefined
    return {
      value: option.value,
      label: option.label ?? String(hz),
      ...(Number.isFinite(hz) && { hz }),
      ...(bit !== undefined && { bit })
    }
  }
  const factor = factorOf(option.label)
  const field = config.fields[rawId]
  const bit = field && factor !== undefined ? encodeBits(field, factor) : undefined
  return {
    value: option.value,
    label: option.label ?? String(option.value),
    ...(factor !== undefined && { factor }),
    ...(bit !== undefined && { bit })
  }
}

const uiNodes = ui.cells.map((cell) => cell._data).filter((data) => data?.id && data.type !== 'label')
const nodeById = new Map()
for (const data of uiNodes) {
  const rawId = data.id
  const kind = config.sources.includes(rawId)
    ? 'source'
    : data.type === 'mux'
      ? 'mux'
      : data.type === 'select'
        ? (config.multipliers.includes(rawId) ? 'multiplier' : 'divider')
        : 'output'
  const node = {
    id: mapId(rawId),
    kind,
    label: config.labels[rawId] ?? data.label ?? rawId
  }
  if (kind === 'source') {
    const fixedHz = config.fixedHz?.[rawId] ?? core?.rcc?.nodes?.[config.coreNode?.[rawId]]?.nominalHz
    if (fixedHz !== undefined) node.fixedHz = fixedHz
    if (data.options?.length) {
      const field = config.fields[rawId]
      if (field) node.field = field
      node.options = data.options.map((option) => optionOf(rawId, data, option))
    }
  } else if (data.type === 'mux') {
    const field = config.fields[rawId]
    if (field) node.field = field
    node.options = (data.options ?? []).map((option) => optionOf(rawId, data, option))
  } else if (data.type === 'select') {
    if (config.fixedFactors?.[rawId] !== undefined) {
      node.fixedFactor = config.fixedFactors[rawId]
    } else if (config.timerDivs?.[rawId]) {
      node.control = config.timerDivs[rawId].control
      node.mode = 'doubleUnlessDiv1'
      node.inid = config.timerDivs[rawId].inid
    } else {
      const field = config.fields[rawId]
      if (field) node.field = field
      node.options = (data.options ?? []).map((option) => optionOf(rawId, data, option))
    }
  }
  if (data.inid !== undefined && node.inid === undefined) {
    node.inid = config.rewire[rawId] ?? mapSource(data.inid)
  }
  nodeById.set(node.id, node)
}

for (const node of config.synthetic) nodeById.set(node.id, structuredClone(node))
for (const [rawId, inid] of Object.entries(config.rewire)) {
  const node = nodeById.get(mapId(rawId))
  if (node) node.inid = inid
}

if (config.coreOutputs) {
  const coreParent = { SYSCLK: 'SYSCLK_CLK', HCLK: 'HCLK_CLK', PCLK: 'PCLK_CLK', TIM_PCLK: 'TIM_PCLK_CLK', PLL: 'PLL_MUL', HSI: 'HSI_SRC', HSE: 'HSE_SRC', LSI: 'LSI_SRC', LSE: 'LSE_SRC', HSI10M: 'HSI10M_SRC', LSC: 'LSC_CLK' }
  const coreTarget = { ADC: 'ADC_CLK', PWR: 'PWR_CLK', DMA: 'DMA_CLK', FCLK: 'FCLK_CLK', SYSTICK: 'SYSTICK_CLK', RCC: 'RCC_CLK', FMC: 'FMC_CLK', USB: 'USB_CLK', IWDG: 'IWDG_CLK', LCD: 'LCD_CLK', CAN: 'CAN_CLK', LPTIM1: 'LPTIM_CLK', RTC: 'RTC_CLK', LSC: 'LSC_CLK', MCO: 'MCO_CLK' }
  const representedCore = (coreId) => Object.entries(config.coreNode)
    .some(([rawId, mapped]) => mapped === coreId && nodeById.has(mapId(rawId)))
  for (const coreId of Object.keys(rcc.nodes)) {
    if (coreId === 'HSISYS' || representedCore(coreId)) continue
    const target = coreTarget[coreId] ?? `${coreId}_CLK`
    if (nodeById.has(target)) continue
    const coreNode = rcc.nodes[coreId]
    if (!coreNode?.parent) continue
    nodeById.set(target, {
      id: target,
      kind: 'output',
      label: coreId,
      inid: coreParent[coreNode.parent] ?? `${coreNode.parent}_CLK`
    })
  }
}
for (const [coreId, target] of Object.entries(config.extraOutputs)) {
  if (!nodeById.has(target)) {
    nodeById.set(target, { id: target, kind: 'output', label: coreId, inid: 'PCLK_CLK' })
  }
}

if (config.core) {
  const hse = rcc.nodes.HSE
  if (hse?.rangeHz && nodeById.has('HSE_SRC')) nodeById.get('HSE_SRC').limits = { minHz: hse.rangeHz[0], maxHz: hse.rangeHz[1] }
  const pll = rcc.nodes.PLL
  if (nodeById.has('PLL_MUL')) {
    nodeById.get('PLL_MUL').limits = {
      ...(pll?.inputRangeHz && { inputMinHz: pll.inputRangeHz[0], inputMaxHz: pll.inputRangeHz[1] }),
      maxHz: 72000000
    }
  }
  if (nodeById.has('CAN_CLK')) nodeById.get('CAN_CLK').limits = { requiredHz: [20000000, 40000000] }
  if (config.usbConstraints && nodeById.has('USB_CLK')) {
    nodeById.get('USB_CLK').limits = { requiredHz: 48000000 }
    nodeById.get('USB_CLK').constraints = {
      variants: [
        {
          id: 'usb-rm',
          requiredFields: { 'RCC_ICSCR.HSI_FS': 2, 'RCC_PLLCFGR.PLLSRC': 2, 'RCC_PLLCFGR.PLLMUL': 1 },
          source: '参考手册 V0.2 §8.1.5（HSI 16 MHz ×3）',
          status: 'confirmed'
        },
        {
          id: 'usb-sdk',
          requiredFields: { 'RCC_ICSCR.HSI_FS': 4, 'RCC_PLLCFGR.PLLSRC': 2, 'RCC_PLLCFGR.PLLMUL': 0 },
          source: 'SDK V1.1.2 USB 虚拟串口示例（HSI 24 MHz ×2）',
          status: 'source-conflict'
        }
      ]
    }
  }
}

const orderIndex = new Map(config.order.map((id, index) => [id, index]))
const nodes = [...nodeById.values()].sort((left, right) => {
  const leftIndex = orderIndex.get(left.id) ?? 10000
  const rightIndex = orderIndex.get(right.id) ?? 10000
  return leftIndex - rightIndex || left.id.localeCompare(right.id)
})

const byId = new Map(nodes.map((node) => [node.id, node]))
function consumerPath(id) {
  const chain = []
  const seen = new Set()
  let current = id
  while (current && byId.has(current) && !seen.has(current)) {
    seen.add(current)
    const node = byId.get(current)
    chain.unshift(current)
    if (node.kind === 'mux' || node.kind === 'source') break
    current = node.inid
  }
  return chain
}
const consumerPaths = {}
for (const node of nodes) {
  if (node.kind !== 'output') continue
  consumerPaths[node.id.replace(/_CLK$/, '')] = consumerPath(node.id)
}
if (config.series === 'PY32F072E') {
  for (const [instance, bus] of Object.entries(peripheralBusSources)) {
    if (!consumerPaths[instance]) consumerPaths[instance] = consumerPaths[bus]
  }
}

const clock = {
  format: 'mcu-clock-tree/1',
  series: config.series,
  vendor: config.vendor,
  source: config.source,
  nodes,
  consumerPaths,
  formulas: {
    PCLK: 'HCLK / PPRE',
    TIM_PCLK: 'PPRE == 1 ? PCLK : PCLK * 2',
    ADC_CLK: 'PCLK / ADCDIV'
  },
  gaps: (rcc?.gaps ?? []).map(({ id, detail }) => ({
    id,
    detail: id === 'rtc-hal-comment'
      ? 'HAL HSE_DIV128 macro comment says /32; RM and this package use /128.'
      : detail
  }))
}

fs.mkdirSync(path.dirname(outputPath), { recursive: true })
fs.writeFileSync(outputPath, JSON.stringify(clock, null, 2) + '\n')
console.log(`Exported ${nodes.length} ${clock.format} nodes, ${Object.keys(consumerPaths).length} consumer paths to ${outputPath}`)
