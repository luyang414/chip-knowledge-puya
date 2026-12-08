# GPIO 复用与工程接入

GPIO 配置解决“哪个外设信号落到哪个封装引脚、用什么复用功能和电气参数”，与芯片内部的信号选择、封装引脚和工程占用同时相关。

## 1. 查询

- `query.cjs` 的 `action=pins`，传 `instance` 和 `signals`，或传 `selections` 让脚本按模式和选项推导所需信号。
- 返回按信号分组的封装候选，每项包含 pad、脚号、端口/位、AF 值和共享组。
- 传 `selectedPins` 和 `occupiedPins` 检查工程实际引脚组合；组合与占用冲突时返回 `conflict`。

## 2. 配置模型

| 配置项 | 含义 | 注意 |
| --- | --- | --- |
| `Pin Number` / `Pin Name` | 封装脚号和 pad 名 | 不同封装不能混用 |
| `Signal` | 外设信号，如 `USART2_RX`、`ADC1_IN4` | 只有当前模式真正使用的信号才可选 |
| `Mode` | 输入、输出、复用、模拟等 | 复用功能用 AF 模式，ADC 输入用模拟模式 |
| `Pull` | 上拉、下拉、浮空 | 按板级电路和外部器件决定 |
| `Speed` | 输出翻转速度 | 高速信号和低功耗要求需要权衡 |
| `Output Level` | 初始化时的输出电平 | 避免上电毛刺和误触发 |
| `Alternate` | 复用功能号（AF） | 必须是目标 SDK 中真实存在的宏 |

同一 pad 可以复用为多个信号，但同一时间只能采用一个功能。查询返回的是芯片候选，不是工程已经采用的连接；必须结合板图、工程现有配置和 `occupiedPins` 判断。

## 3. 代码接入

1. 先确认封装、pad 和 AF；在工程现有 GPIO 初始化或 MSP 回调中处理，不另建一套 GPIO 初始化。
2. 打开对应端口时钟（HAL 的 `__HAL_RCC_GPIOx_CLK_ENABLE` 或 LL 的端口时钟使能）。
3. 需要初始电平的输出脚先写 `HAL_GPIO_WritePin`/`LL_GPIO_SetOutputPin`，再配置为输出，避免上电瞬态。
4. 填 `GPIO_InitStruct` 的 `Pin`、`Mode`、`Pull`、`Speed`、`Alternate`（HAL）或对应 LL 字段，调用 `HAL_GPIO_Init`/`LL_GPIO_Init`。
5. 使用 EXTI 时，把引脚配置为 `GPIO_EXTIx` 复用/中断模式，按 EXTI 线分组接入共享 handler，例如 `EXTI0_1_IRQHandler` 中调用 `HAL_GPIO_EXTI_IRQHandler(GPIO_PIN_x)`。
6. 复用功能号、端口和引脚号必须来自目标工程实际 SDK；不同封装/系列的 AF 编号可能不同。

## 4. 检查清单

- [ ] 脚号、pad、AF 与目标封装和板图一致。
- [ ] 只配置当前模式实际需要的信号；未使用信号不占用引脚。
- [ ] 同一 pad 未被其它外设或工程用途占用，冲突已记录并解决。
- [ ] 端口时钟在 GPIO 初始化前打开。
- [ ] 输出初始电平、上下拉和速度符合板级电路。
- [ ] EXTI 线分组与共享 handler 正确，NVIC 使能与工程中断策略一致。
- [ ] 构建后确认 GPIO 初始化函数被调用，引脚状态符合预期。
