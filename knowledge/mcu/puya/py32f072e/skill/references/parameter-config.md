# 外设参数配置

## 1. 从实例到生效参数

已知外设实例时，可以用 `parameters` 查知识包字段和取值。需要同时核对参数与资源时，用 `resolve`；需要发现实例时，用 `instances`。参数结果应用实例覆盖和封装裁剪。`parameters.json` 按 `MODE`、`Parameter`（含 `groups`）、`GPIO`、`NVIC`、`DMA` 模块组织，查询返回的是展平后的字段表；查看 `type`、单位、范围及 `options`，用机器字段名和选项 `value` 构造请求。`boolean` 字段用 `true`/`false`；ADC 的 `INx` 通道选择就是这一类。查询字段和值用于配置请求。编写 C 代码时，按工程 SDK 核对对应字段和宏，例如 TIM 查询字段 `CounterPeriod` 对应 HAL 的 `TIM_Base_InitTypeDef.Period`。

`templateInitial` 记录知识包的参考初值，只作为提示。工程实选值从实际配置或源码取得，作为 `selections` 传入；同时传 `selectedPins`、`occupiedPins`、`channel`、`occupiedChannels` 时才进行工程资源核对。

## 2. 选值请求

```json
{
  "action": "resolve",
  "instance": "USART1",
  "selections": {
    "Mode": "Asynchronous",
    "DataDirection": "RX",
    "HardwareFlowControl": "disable"
  },
  "selectedPins": { "RX": { "pad": "PA10", "af": 1 } },
  "occupiedPins": [],
  "clock": {
    "values": {
      "HSI_SRC": 24000000,
      "SYSCLK_SEL": "HSISYS",
      "AHB_DIV": "div4",
      "APB_DIV": "div1"
    }
  }
}
```

ADC 单通道请求示例：

```json
{
  "action": "resolve",
  "instance": "ADC1",
  "selections": { "IN4": true, "RegularSamplingTime1": "cycles285" },
  "clock": {
    "values": {
      "HSI_SRC": 24000000,
      "SYSCLK_SEL": "HSISYS",
      "AHB_DIV": "div4",
      "APB_DIV": "div1",
      "ADC_DIV": "div2"
    }
  }
}
```

`selections` 的值必须来自工程实际配置。`Mode` 等枚举字段使用 `parameters.json` 的原始 `value`，不是界面 `label`；`INx` 等 `boolean` 字段使用 JSON 布尔值。数值字段按 `unit`、`min`/`max` 或 `ranges` 检查；`appliesWhen` 不成立时字段返回 `not_applicable`。

## 3. 参数状态

| 状态 | 含义 | 处理 |
| --- | --- | --- |
| `available` | 字段适用，返回选项或范围 | 继续选择或核对 |
| `not_applicable` | 当前模式/条件不适用 | 不写入该字段 |
| `missing_input` | 缺少会改变结果的条件 | 按 `missing` 补齐，不猜 |
| `options` | 有效枚举值，可能已被实例或封装裁剪 | 只能从有效值中选择 |
| `disabledWhen` | 选项在当前条件下禁用 | 换有效选项 |
| `templateInitial` | 知识包参考初值且仍在有效选项中 | 仅作提示，不代替工程值 |

## 4. 从选值核对资源

- **引脚**：枚举选项或 `boolean` 通道字段的 `signals` 描述所需外设信号；ADC 的 `INx` 选中 `true` 后才产生 `ADC1_INx`。脚本用实例和信号查封装的 AF 候选。核实板图上的连线后，传 `selectedPins` 和 `occupiedPins`，查看 `data.evaluation.pins.selectionStatus`。
- **DMA**：先按实例和方向查请求及候选通道，再传 `channel` 和 `occupiedChannels` 核对所选通道。仅在已检查相关工程代码、确实没有其它占用时传空占用数组。
- **NVIC**：查询外设实例及使用的 DMA 通道对应的向量，同时查看同向量的其它来源和工程已有启用状态。
- **RCC**：用 `rcc` 查门控及工作时钟来源，频率由 `clock.values` 经 `clock-resolve` 计算。回执标记 `sourceScope: "bus"` 时，时钟路径只到 APB/AHB 总线，具体外设的运行时钟和分频按 SDK 核对。完整时钟链见 `ips/_shared/RCC.md` 和 `clock.json`。
- **资源冲突**：如果提供的占用信息显示引脚或 DMA 通道冲突，按 `conflict` 处理。共享向量可能由多实例合法共用，结合当前优先级、使能和 handler 分派复核。

## 5. 交付参数结果

报告时区分三类值：芯片允许的候选（查询返回）、知识包参考初值（`templateInitial`）、工程实际采用值（`selections`）。只把第三类写进工程代码；前两类用于说明依据和候选项。缺少工程输入时，把缺项和已确认的候选一起交给用户，不把候选说成最终配置。
