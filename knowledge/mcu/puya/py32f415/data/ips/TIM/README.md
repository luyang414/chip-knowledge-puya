# TIM 专项

- 实例与 profile：
  - `TIM1`、`TIM8` → `F415/advanced_tim1_8`
  - `TIM2`、`TIM3` → `F415/general_tim2_3`
  - `TIM6`、`TIM7` → `F415/basic_tim6_7`
- 资料：参考手册 V0.5 第 19 章（TIM1/TIM8）、第 20 章（TIM2/TIM3）、第 21 章（TIM6/TIM7）；SDK `py32f415_hal_tim.h`、`py32f415_hal_tim_ex.h`；例程 `Projects/PY32F415-STK/Example/TIM/`
- 时钟：`TIM_PCLK1`（TIM2/3/6/7）、`TIM_PCLK2`（TIM1/8）；门控 `RCC_APBENR1.TIMxEN`
- 中断：每个定时器的 BRK/UP/TRG_COM/CC 或单向量；DMA 请求见 `dma` 查询

## 参数

高级定时器导出 185 个字段，通用定时器 140 个，基本定时器 7 个。核心分为：

- 时基：`Prescaler`、`CounterMode`、`CounterPeriod`、`InternalClockDivision`、`RepetitionCounter`（仅高级）、`AutoReloadPreload`、`OnePulseMode`。
- 通道：`ChannelN_Mode_OC/PWM/Forced`、`ChannelN_Pulse`、`ChannelN_ICSelection`、`ChannelN_InputFilter`、`ChannelN_PolaritySelection`、互补输出与空闲状态。
- 触发、从机、编码器、PWM 输入、霍尔、断路（Break）与死区：`DeadTime`、`BreakState`、`BreakFilter`、`BreakCompXInput`、`TriggerSource`、`SlaveMode` 等。

## 要点

- TIM2 是 32 位计数器，其余为 16 位；只有 TIM1/TIM8 有重复计数器和完整断路/互补输出。
- 计数频率按 `TIM_PCLK / (PSC + 1)`；APB 预分频不为 1 时 TIM_PCLK 为 PCLK × 2。
- 通道模式字段彼此关联：先选 `ChannelN` 的模式，再填该模式的参数。
- 断路输入来源包含 COMP1–3，需先配置对应比较器。

## 缺口

- 大量字段的适用条件由模式决定，查询只保留静态条件；按参考手册章节和 SDK 例程核对。
- 未提供 PWM/死区计算，也没有行为级验证。
