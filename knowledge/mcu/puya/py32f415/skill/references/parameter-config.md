# 外设参数配置

## 1. 从实例到生效参数

基础包没有 `ips/<IP>/parameters.json`，`parameters` 和 `resolve` 的参数部分返回 `not_covered`。可用的结构化入口是实例清单与资源查询：`instances` 发现实例，`pins`/`pin` 查引脚复用，`nvic` 查中断，`dma` 查请求与通道，`rcc` 查门控与工作时钟。

已知外设实例时，先按下列顺序核对：

1. `instances` 确认实例存在。
2. `pins` 带上实例和所需信号，确认封装上的 pad/AF 候选。
3. `nvic` 查实例或 DMA 通道的向量和共享实例。
4. `dma` 查方向、请求和通道候选。
5. `rcc` 查门控和时钟路径；频率用工程 `clock.values` 求值。

编写 C 代码时，按工程 SDK 核对字段和宏，例如 UART 的 `UART_HandleTypeDef.Init.BaudRate` 与 `py32f415_hal_uart.h`。

## 2. 选值请求

```json
{
  "action": "resolve",
  "instance": "UART1",
  "selectedPins": { "TX": { "pad": "PB13", "af": 9 } },
  "occupiedPins": [],
  "clock": {
    "values": {
      "HSI_SRC": 24000000,
      "SYSCLK_SEL": "HSISYS",
      "AHB_DIV": "div1",
      "APB1_DIV": "div1"
    }
  }
}
```

`selections` 只在包内有参数目录时生效；本基础包不要用它推断配置。引脚和时钟值必须来自工程实际配置。

## 3. 状态

| 状态 | 含义 | 处理 |
| --- | --- | --- |
| `available` | 字段适用，返回选项或范围 | 继续选择或核对 |
| `not_covered` | 本发布没有该实例、参数或资源 | 回到 SDK 和手册核对 |
| `missing_input` | 缺少会改变结果的条件 | 按 `missing` 补齐，不猜 |
| `options` | 有效枚举值，可能已被实例或封装裁剪 | 只能从有效值中选择 |
| `disabledWhen` | 选项在当前条件下禁用 | 换有效选项 |
| `templateInitial` | 知识包参考初值且仍在有效选项中 | 仅作提示，不代替工程值 |

## 4. 从选值核对资源

- **引脚**：脚本用实例和信号查封装的 AF 候选。核实板图上的连线后，传 `selectedPins` 和 `occupiedPins`，查看 `data.evaluation.pins.selectionStatus`。
- **DMA**：先按实例和方向查请求及候选通道，再传 `channel` 和 `occupiedChannels` 核对所选通道。仅在已检查相关工程代码、确实没有其他占用时传空占用数组。
- **NVIC**：查询外设实例及使用的 DMA 通道对应的向量，同时查看同向量的其他来源和工程已有启用状态。
- **RCC**：用 `rcc` 查门控及工作时钟来源，频率由 `clock.values` 经 `clock-resolve` 计算。回执标记 `sourceScope: "bus"` 时，时钟路径只到 APB/AHB 总线，具体外设的运行时钟和分频按 SDK 核对。完整时钟链见 `ips/_shared/RCC.md` 和 `clock.json`。
- **资源冲突**：如果提供的占用信息显示引脚或 DMA 通道冲突，按 `conflict` 处理。共享向量可能由多实例合法共用，结合当前优先级、使能和 handler 分派复核。

## 5. 交付参数结果

报告时区分三类值：芯片允许的候选（查询返回）、知识包参考初值（`templateInitial`）、工程实际采用值（工程配置）。只把第三类写进工程代码；前两类用于说明依据和候选项。缺少工程输入时，把缺项和已确认的候选一起交给用户，不把候选说成最终配置。
