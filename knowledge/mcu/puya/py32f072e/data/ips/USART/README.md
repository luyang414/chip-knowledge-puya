# USART 接入补充

本页只写 USART 会改变实现决策的内容；参数、引脚、时钟和覆盖用查询结果，系列代码接入用本 Skill 的名称和 `read_skill.path: "references/code-integration.md"` 读取。

## 模式与 SDK 入口

| `Mode` | HAL 句柄类型 | 初始化函数 | 使用 HAL 状态机时的 IRQ 转发 |
| --- | --- | --- | --- |
| `Asynchronous` | `UART_HandleTypeDef` | `HAL_UART_Init` | `HAL_UART_IRQHandler` |
| `SingleWire` | `UART_HandleTypeDef` | `HAL_HalfDuplex_Init` | `HAL_UART_IRQHandler` |
| `MultiprocessorCommunication` | `UART_HandleTypeDef` | `HAL_MultiProcessor_Init` | `HAL_UART_IRQHandler` |
| `LIN` | `UART_HandleTypeDef` | `HAL_LIN_Init` | `HAL_UART_IRQHandler` |
| `Synchronous` | `USART_HandleTypeDef` | `HAL_USART_Init` | `HAL_USART_IRQHandler` |
| `IRDA` | `IRDA_HandleTypeDef` | `HAL_IRDA_Init` | `HAL_IRDA_IRQHandler` |
| `SmartCard`、`SmartCardWithCardClock` | `SMARTCARD_HandleTypeDef` | `HAL_SMARTCARD_Init` | `HAL_SMARTCARD_IRQHandler` |

可选模式以当前实例的 `data.parameters.Mode.options` 为准。LL 工程使用 `LL_USART_InitTypeDef` 和 `LL_USART_Init`；异步模式调用 `LL_USART_ConfigAsyncMode`，同步模式另配 CK 并调用 `LL_USART_ClockInit`。

## 异步收发的 SDK 例程

SDK 1.1.2 的 HAL 例程在 `Projects/PY32F072E-STK/Example/USART/`，LL 例程在 `Projects/PY32F072E-STK/Example_LL/USART/`。按下表的目录名查找，先读 `readme.txt`，再看本次涉及的初始化、IRQ 或回调。

| 工作方式 | HAL 目录 | LL 目录 |
| --- | --- | --- |
| 阻塞收发或低频日志 | `USART_HyperTerminal_Polling` | `USART_HyperTerminal_Polling_Init` |
| 定长中断收发 | `USART_HyperTerminal_IT` | `USART_HyperTerminal_IT_Init` |
| 不定长中断回显 | `USART_HyperTerminal_IndefiniteLengthData_IT` | `USART_HyperTerminal_IndefiniteLengthData_IT` |
| DMA 收发 | `USART_HyperTerminal_DMA` | `USART_HyperTerminal_DMA_Init` |

HAL 不定长例程用 HAL 初始化，IRQ 直接读 `DR` 接收并处理 `ORE`，在中断内等待 `TXE` 后回显。例程说明的单次上限是 128 字节。需要在回显或打印期间持续接收时，可沿用它的 `RXNE` 取数方式，由应用管理缓冲与溢出，将等待发送移到中断之外。HAL DMA 例程使用 12 字节定长接收和 `DMA_NORMAL`，循环接收需要另行适配与验证。例程用的是 STK 板的 USART2，移植时按工程所用实例、料号和板级接线核对资源。

## 实现要点

- `DataDirection=RX` 只配置接收方向，`TX` 只配置发送方向，`TX_RX` 配双向；单线模式按物理信号 `TX` 使用。
- USART3/4 共用 `USART3_4_IRQn`，共享 handler 中按实际启用实例分发，不能重复定义。
- DMA 请求、通道和 IRQ 必须来自查询结果；`__HAL_LINKDMA` 和通道映射顺序按目标 SDK 核对。
- SmartCard 下 `StopBits`、`WordLength`、`Parity` 的有效选项会收窄，按当前实例查询结果重新检查。

## 易错点

- 先用 `rcc` 确认 USART 工作频率。`HAL_RCC_GetPCLK1Freq()` 根据 HCLK 和 RCC 分频寄存器推算 PCLK。以 8 MHz、16 倍过采样、目标 115200 bit/s 为例，`BRR=69`，实际约 115942 bit/s，误差约 +0.64%。
- 异步 RX-only 只检查 RX 引脚，不要误配 TX；单线模式使用物理 TX。
- 构建结果以实际命令、退出码和 ELF/map 为准，不把 SDK 示例当作已经接入。
