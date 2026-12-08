# TIM 接入补充

本页只写 TIM 会改变实现决策的内容；参数、时钟和覆盖用查询结果，系列代码接入用本 Skill 的名称和 `read_skill.path: "references/code-integration.md"` 读取。

## 实例与类型

| 实例 | 类型 | 当前切片关注点 |
| --- | --- | --- |
| `TIM1` | 高级定时器 | 时基、16 位 RCR、计数模式 |
| `TIM2`、`TIM3` | 通用定时器 | TIM2 为 32 位计数器，TIM3 为 16 位计数器 |
| `TIM6`、`TIM7` | 基本定时器 | 只有向上计数和基础时基 |
| `TIM14`、`TIM15`、`TIM16`、`TIM17` | 通用/单通道定时器 | 时基；通道、断/死区和触发未覆盖 |

实际 profile 以 `ips.json` 的 `profile` 为准，不能用同一个 TIM 参数集套所有实例。

## 时基

当前已验证的内部时钟计数器/时基配置如下；其它字段在 `parameters.json` 中可查，但行为未验证：

- `Prescaler`：PSC；
- `CounterMode`：up/down/center 模式，基本定时器只有 up；
- `CounterPeriod`：ARR，TIM2 是 32 位，其它当前实例是 16 位；
- `InternalClockDivision`：CKD，基本定时器和部分单通道实例可能没有；
- `RepetitionCounter`：RCR，高级/部分通用实例才有，TIM1 为 16 位；
- `AutoReloadPreload`：ARR 预装载。

边沿对齐向上计数的周期频率是 `TIM_PCLK / (PSC + 1) / (ARR + 1)`。更新事件频率还取决于计数模式和重复计数器。先用 `rcc` 取得实际 `TIM_PCLK`，它可能随 APB 档位倍频。

TIM3 边沿对齐向上计数的 PWM 模式 1 可用 `calculate` 的 `tim.pwm` 计算时基和比较值。TIM1 的 `tim.dead_time` 计算互补输出的死区，使用 `CKD` 选择的 `tDTS` 换算 `DTG`。

## TIM14 PWM

用 `peripheral_config(TIM14)` 查单通道 PWM 的 SDK 参数、逻辑信号和范围。HAL 字段叫 `TIM_Base_InitTypeDef.Period`，`parameters` 查询中的字段为 `CounterPeriod`。HAL 头文件记录的存储范围包含 0，TIM14 的 ARR 为 0 时停止计数，因此 PWM 必须使用 1–65535。

## 未覆盖

其它实例的通道输出、输入捕获、编码器、从机触发、主从同步、Break/死区、DMA 和中断事件按对应参考手册和 SDK 的 `Example/TIM/` 例程核对。
