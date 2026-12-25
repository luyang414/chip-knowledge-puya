'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { canvasNodes, clockGraph } = require('../../../../../tools/lib/v3-clock.cjs')

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const source = path.join(__dirname, '..')
const moduleJson = readJson(path.join(source, 'module.json'))

function argOf(name, fallback) {
  const index = process.argv.indexOf(name)
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback
}

const v3Root = argOf('--template-root', process.env.V3_ROOT)
if (!v3Root) throw new Error('--template-root or V3_ROOT is required')

const F415 = {
  series: 'PY32F415',
  vendor: 'Puya',
  ui: path.join(v3Root, 'v3', 'ips', '_CLOCK', 'ui', 'F415', 'ui.cjs'),
  source: '参考手册 V0.5 §6.3 时钟结构与 RCC 寄存器、X6 时钟画布 F415、SDK V0.5.1',
  sources: ['HSI_CLK', 'HSE_CLK', 'LSI_CLK', 'HSI10M_CLK'],
  multipliers: ['PLL_MUL'],
  fixedHz: { LSI_CLK: 32768, HSI10M_CLK: 10000000 },
  fixedFactors: { SYSTICK_DIV8: 8 },
  timerDivs: {
    APB1_TIM_CLK_DIV: { id: 'APB1_TIM_DIV', control: 'APB1_DIV', inid: 'PCLK1_CLK' },
    APB2_TIM_CLK_DIV: { id: 'APB2_TIM_DIV', control: 'APB2_DIV', inid: 'PCLK2_CLK' }
  },
  rename: {
    HSI_CLK: 'HSI_SRC',
    HSE_CLK: 'HSE_SRC',
    LSI_CLK: 'LSI_SRC',
    HSI10M_CLK: 'HSI10M_SRC',
    PLLXTPRE: 'PLL_SRC_SEL',
    PLL_MUL: 'PLL_MUL',
    SYS_CLK_SEL: 'SYSCLK_SEL',
    HSI_DIV: 'HSI_DIV',
    AHB_DIV: 'AHB_DIV',
    APB1_DIV: 'APB1_DIV',
    APB2_DIV: 'APB2_DIV',
    APB_CLK: 'PCLK1_CLK',
    APB2_SLAVE_CLK: 'PCLK2_CLK',
    APB1_TIM_CLK_DIV: 'APB1_TIM_DIV',
    APB2_TIM_CLK_DIV: 'APB2_TIM_DIV',
    APB1_TIM_CLK: 'APB1_TIM_CLK',
    APB2_TIM_CLK: 'APB2_TIM_CLK',
    ADC_CLK_MODE: 'ADC_MODE_SEL',
    ADC_CLK_SEL: 'ADC_SEL',
    ADC_PCLK_DIV: 'ADC_PCLK_DIV',
    ADC_CLK_DIV: 'ADC_DIV',
    ADC_CLK: 'ADC_CLK',
    PLL_ADC_DIV: 'PLL_ADC_DIV',    PVD_CLK_SEL: 'PVD_SEL',
    LPTIM1_CLK_SEL: 'LPTIM_SEL',
    COMP1_CLK_SEL: 'COMP1_SEL',
    COMP2_CLK_SEL: 'COMP2_SEL',
    COMP3_CLK_SEL: 'COMP3_SEL',
    PVD_CLK: 'PVD_CLK',
    LPTIM1_CLK: 'LPTIM_CLK',
    COMP1_CLK: 'COMP1_CLK',
    COMP2_CLK: 'COMP2_CLK',
    COMP3_CLK: 'COMP3_CLK',
    MCO1_CLK_SEL: 'MCO1_SEL',
    MCO2_CLK_SEL: 'MCO2_SEL',
    MCO1_CLK_DIV: 'MCO1_DIV',
    MCO2_CLK_DIV: 'MCO2_DIV',
    MCO1_CLK: 'MCO1_CLK',
    MCO2_CLK: 'MCO2_CLK',
    FCLK: 'FCLK_CLK',
    SYSTICK_DIV8: 'SYSTICK_DIV',
    SYSTICK: 'SYSTICK_CLK',
    CPU_DMA_CLK: 'DMA_CLK',
    RCC_CLK: 'RCC_CLK',
    IWDG_CLK: 'IWDG_CLK'
  },
  labels: {
    SYS_CLK_SEL: 'SW',
    PLLXTPRE: 'PLLSRC',
    PLL_MUL: 'PLL',
    HSI_DIV: 'HSI DIV',
    MCO1_CLK_SEL: 'MCO1',
    MCO2_CLK_SEL: 'MCO2',
    MCO1_CLK_DIV: 'MCO1 PRESC',
    MCO2_CLK_DIV: 'MCO2 PRESC',
    APB_CLK: 'PCLK1',
    APB2_SLAVE_CLK: 'PCLK2',
    APB1_TIM_CLK_DIV: 'APB1 TIM',
    APB2_TIM_CLK_DIV: 'APB2 TIM',
    APB1_TIM_CLK: 'TIM PCLK1',
    APB2_TIM_CLK: 'TIM PCLK2',
    ADC_CLK_MODE: 'ADC CKMODE',
    ADC_CLK_DIV: 'ADC PRESC',
    ADC_PCLK_DIV: 'ADC PCLK2 PRESC',
    PLL_ADC_DIV: 'PLL ADC DIV',
    CPU_DMA_CLK: 'CPU/DMA'
  },
  rewire: {
    AHB_DIV: 'SYSCLK_CLK',
    APB1_DIV: 'HCLK_CLK',
    APB2_DIV: 'HCLK_CLK',
    APB1_TIM_CLK_DIV: 'PCLK1_CLK',
    APB2_TIM_CLK_DIV: 'PCLK2_CLK',
    FCLK: 'HCLK_CLK',
    SYSTICK_DIV8: 'HCLK_CLK',
    CPU_DMA_CLK: 'HCLK_CLK',
    ADC_PCLK_DIV: 'PCLK2_CLK',
    RCC_CLK: 'HSI10M_SRC'
  },
  synthetic: [
    { id: 'SYSCLK_CLK', kind: 'output', label: 'SYSCLK', inid: 'SYSCLK_SEL', limits: { maxHz: 96000000 } },
    { id: 'HCLK_CLK', kind: 'output', label: 'HCLK', inid: 'AHB_DIV' }
  ],
  instanceInputs: {
    UART1: 'PCLK1_CLK', UART2: 'PCLK1_CLK', UART3: 'PCLK2_CLK',
    I2C1: 'PCLK1_CLK', SPI2: 'PCLK1_CLK', DAC: 'PCLK1_CLK', WWDG: 'PCLK1_CLK', BKP: 'PCLK1_CLK', PWR: 'PCLK1_CLK',
    SPI1: 'PCLK2_CLK', VREFBUF: 'PCLK2_CLK',
    OPA1: 'PCLK2_CLK', OPA2: 'PCLK2_CLK', OPA3: 'PCLK2_CLK', OPA4: 'PCLK2_CLK',
    TIM1: 'APB2_TIM_CLK', TIM8: 'APB2_TIM_CLK',
    TIM2: 'APB1_TIM_CLK', TIM3: 'APB1_TIM_CLK', TIM6: 'APB1_TIM_CLK', TIM7: 'APB1_TIM_CLK',
    ADC1: 'ADC_CLK', ADC2: 'ADC_CLK',
    COMP1: 'COMP1_CLK', COMP2: 'COMP2_CLK', COMP3: 'COMP3_CLK',
    LPTIM: 'LPTIM_CLK', IWDG: 'IWDG_CLK', CRC: 'DMA_CLK', RCC: 'RCC_CLK'
  },
  order: [
    'HSI_SRC', 'HSE_SRC', 'LSI_SRC', 'HSI10M_SRC',
    'HSI_DIV', 'PLL_SRC_SEL', 'PLL_MUL',
    'SYSCLK_SEL', 'SYSCLK_CLK',
    'AHB_DIV', 'HCLK_CLK',
    'APB1_DIV', 'PCLK1_CLK', 'APB2_DIV', 'PCLK2_CLK',
    'APB1_TIM_DIV', 'APB1_TIM_CLK', 'APB2_TIM_DIV', 'APB2_TIM_CLK',
    'ADC_SEL', 'PLL_ADC_DIV', 'ADC_MODE_SEL', 'ADC_DIV', 'ADC_PCLK_DIV', 'ADC_CLK',
    'MCO1_SEL', 'MCO1_DIV', 'MCO1_CLK', 'MCO2_SEL', 'MCO2_DIV', 'MCO2_CLK',
    'PVD_SEL', 'PVD_CLK', 'LPTIM_SEL', 'LPTIM_CLK',
    'COMP1_SEL', 'COMP1_CLK', 'COMP2_SEL', 'COMP2_CLK', 'COMP3_SEL', 'COMP3_CLK',
    'SYSTICK_DIV', 'SYSTICK_CLK', 'DMA_CLK', 'FCLK_CLK', 'RCC_CLK', 'IWDG_CLK'
  ]
}

const series = argOf('--series', moduleJson.series)
if (series !== F415.series) throw new Error(`Unsupported clock series: ${series}`)
const outputPath = argOf('--output')
if (!outputPath) throw new Error('--output is required for clock comparison')
const ui = require(F415.ui)

const mapId = (rawId) => F415.rename[rawId] ?? rawId
const mapSource = (rawId) => rawId === 'SYS_CLK_SEL' ? 'SYSCLK_CLK' : mapId(rawId)
const nodeById = canvasNodes(ui, F415, {
  muxInput: mapSource,
  nodeInput: mapId,
  numericSourceValues: true
})

for (const [instance, inid] of Object.entries(F415.instanceInputs)) {
  const id = instance + '_CLK'
  if (!nodeById.has(id)) nodeById.set(id, { id, kind: 'output', label: instance, inid })
}

const hse = nodeById.get('HSE_SRC')
if (hse) hse.limits = { minHz: 4000000, maxHz: 32000000 }
const pll = nodeById.get('PLL_MUL')
if (pll) pll.limits = { inputMinHz: 4000000, inputMaxHz: 48000000, maxHz: 144000000 }
const adc = nodeById.get('ADC_CLK')
if (adc) adc.limits = { minHz: 8000000, maxHz: 32000000 }

const { nodes, consumerPaths } = clockGraph(nodeById, F415.order)
const clock = {
  format: 'mcu-clock-tree/1',
  series: F415.series,
  vendor: F415.vendor,
  source: F415.source,
  nodes,
  consumerPaths,
  formulas: {
    PCLK1: 'HCLK / APB1_PRESC',
    PCLK2: 'HCLK / APB2_PRESC',
    TIM_PCLK1: 'APB1_PRESC == 1 ? PCLK1 : PCLK1 * 2',
    TIM_PCLK2: 'APB2_PRESC == 1 ? PCLK2 : PCLK2 * 2',
    ADC_CLK: 'ADC_CKMODE == ASYNC ? ADC_SEL / ADC_DIV : PCLK2 / ADC_PCLK_DIV'
  },
  gaps: [
    {
      id: 'lsi-frequency',
      detail: '参考手册 V0.5 §6.3.1 写 LSI 为 32.768 kHz；时钟画布默认 40000 Hz。本包按参考手册取 32768 Hz，实际频率以数据手册电气参数为准。'
    },
    {
      id: 'sysclk-max',
      detail: '时钟树按 Normal 模式登记 96 MHz 上限。Boost 模式 128 MHz 尚未建模，需按数据手册和 PWR 配置单独核对。'
    },
    {
      id: 'adc-max',
      detail: 'ADC 时钟上限：2.7–5.5 V 为 32 MHz，4.0–5.5 V 为 48 MHz（数据手册表 5-26）。时钟树按 32 MHz 保守校验，48 MHz 需先确认供电条件。'
    },
    {
      id: 'register-fields',
      detail: 'F415 时钟节点尚未绑定 RCC 寄存器字段编码与位值；档位以时钟画布档位 ID 表示，寄存器字段见参考手册 §6.4。'
    },
    {
      id: 'apbenr4-bus',
      detail: 'APBENR4 同时包含 APB1 与 APB2 外设。本包按参考手册把 DAC/PWR 归 APB1、OPA/VREFBUF 归 APB2；APBENR4 不是总线归属依据，需以时钟结构图复核。'
    }
  ]
}

fs.mkdirSync(path.dirname(outputPath), { recursive: true })
fs.writeFileSync(outputPath, JSON.stringify(clock, null, 2) + '\n')
console.log(`Exported ${nodes.length} ${clock.format} nodes, ${Object.keys(consumerPaths).length} consumer paths to ${outputPath}`)
