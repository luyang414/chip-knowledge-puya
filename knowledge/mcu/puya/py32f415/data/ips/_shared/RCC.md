# PY32F415 RCC 与工程时钟

[时钟树数据](../../clock.json)定义节点、分频、频率约束和消费路径。用 `rcc` 查询实例的门控和工作时钟。只查门控和结构路径时，传 `includeFrequency: false` 并省略 `clock`。完整请求和回执见包内 `references/query-contract.md`。

来源：参考手册 V0.5 §6.3（时钟源、时钟结构、外设时钟）、§6.4（RCC 寄存器），SDK V0.5.1 的 `py32f415_hal_rcc.h`，以及 F415 时钟画布。

## 时钟源

| 源 | 频率 | 说明 |
| --- | --- | --- |
| HSI | 8 / 16 / 24 / 48 MHz | 内部高速时钟，经 `HSI_DIV` 分频后作为 HSISYS |
| HSE | 4–32 MHz | 外部晶振或旁路输入 |
| LSI | 32.768 kHz | 内部低速时钟，供 IWDG、PVD、LPTIM、COMP 使用 |
| HSI10M | 10 MHz | 内部 10 MHz 时钟 |
| PLL | 输入 4–48 MHz，输出 8–144 MHz | 源为 HSI 或 HSE，倍频 x2–x16 |

系统时钟上限：Boost 模式 128 MHz，Normal 模式 96 MHz（数据手册）。

## 总线与派生时钟

- `AHB_DIV`：HCLK = SYSCLK / AHB 预分频（/1–/512）。
- `APB1_DIV`：PCLK1 = HCLK / APB1 预分频（/1–/16）。
- `APB2_DIV`：PCLK2 = HCLK / APB2 预分频（/1–/16）。
- `APB1_TIM_DIV` / `APB2_TIM_DIV`：APBx 预分频不为 1 时，定时器时钟为 PCLKx × 2。
- ADC：异步模式由 `ADC_SEL / ADC_DIV` 得到；同步模式由 `PCLK2 / ADC_PCLK_DIV` 得到。
- PVD、LPTIM、COMP1–3：各自有 PCLK/LSI/HSI 选择器。
- 实例总线：UART1、UART2、I2C1、SPI2、DAC、TIM2/3/6/7 走 PCLK1；UART3、SPI1、OPA1–4、VREFBUF、TIM1/8 走 PCLK2。UART3 的波特率在 SDK 中按 PCLK2 计算。
- 频率上限：SYSCLK 按 Normal 模式 96 MHz 建模（Boost 128 MHz 未建模）；ADC_CLK 按 32 MHz 保守校验（供电 ≥ 4.0 V 时可达 48 MHz）。

## 提供工程时钟

在工程根目录的 `mcustudio.json` 中记录实际选值。键为节点 ID，档位用对应的 `options[].value`，可配置的源频率用 Hz 数值。

```json
{
  "clock": {
    "format": "mcu-clock-config/1",
    "part": "PY32F415C1BTH",
    "packageName": "LQFP48",
    "values": {
      "HSI_SRC": 24000000,
      "HSI_DIV": "div1",
      "SYSCLK_SEL": "HSISYS",
      "AHB_DIV": "div1",
      "APB1_DIV": "div1",
      "APB2_DIV": "div1",
      "ADC_MODE_SEL": "ASYNC",
      "ADC_SEL": "SYSCLK",
      "ADC_DIV": "div2"
    }
  }
}
```

## 实例门控

| 寄存器 | 实例 |
| --- | --- |
| `RCC_AHBENR1` | DMA、CRC |
| `RCC_AHBENR2` | GPIOA/B/C/D/Y |
| `RCC_APBENR1` | TIM1/2/3/6/7/8 |
| `RCC_APBENR2` | LPTIM、WWDG |
| `RCC_APBENR3` | UART1/2/3、I2C1、SPI1/2 |
| `RCC_APBENR4` | SYSCFG、VREFBUF、PWR、ADC1/2、DAC、OPA、COMP |

`APBENR4` 同时包含 APB1 与 APB2 外设，寄存器编号不代表总线归属。本包按参考手册把 DAC/PWR 归 APB1，OPA/VREFBUF 归 APB2；需以时钟结构图复核。

## 已知差异与缺口

- LSI：参考手册 §6.3.1 写 32.768 kHz，F415 时钟画布默认 40000 Hz。本包取参考手册值，实际频率以数据手册电气参数为准。
- NVIC：厂商模板把 TAMPER 与 PVD 排在彼此之前，实际启动文件为 PVD=1、TAMPER=2。本包按启动文件编号，并在 `nvic.json` 的 `sourceConflicts` 记录。
- 时钟节点尚未绑定 RCC 寄存器字段编码与位值，档位以画布档位 ID 表示；寄存器字段见参考手册 §6.4。
- 工程模板当前只提供 MDK-ARM 启动文件；IAR、EIDE、Makefile、CMake 的生成支持尚未登记。
