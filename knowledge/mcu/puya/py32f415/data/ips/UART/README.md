# UART 专项

- 实例：`UART1`、`UART2`、`UART3`
- 资料：参考手册 V0.5 第 28 章；SDK `Drivers/PY32F415_HAL_Driver/Inc/py32f415_hal_uart.h`；例程 `Projects/PY32F415-STK/Example/UART/UART_HyperTerminal_{Polling,IT,DMA}`
- 时钟：`PCLK1`；门控 `RCC_APBENR3.UARTxEN`（`__HAL_RCC_UARTx_CLK_ENABLE`）
- 中断：`UARTx_IRQn`；DMA 请求 `UARTx_RX` / `UARTx_TX`

## 参数（profile `1.0`）

`Mode`、`BaudRate`、`StopBits`、`WordLength`、`Parity`、`MsbFirst`、`TxMode`、`RxMode`、`RxMatchAddr`。

## 要点

- SDK 只有 HAL UART 驱动，没有 LL UART 驱动；不要按 F0 系列的 LL 用法生成代码。
- `BaudRate` 是整数 bit/s；实际误差取决于 PCLK1 与 `BRR` 的计算。
- TX/RX 引脚从 `pins` 查询，实例名 `UART1`…，信号 `TX`、`RX`。
- DMA 收发先查 `dma` 的 `UARTx_RX/TX`，再核对通道占用。

## 缺口

- `RxMatchAddr` 等字段的适用条件由当前模式决定，查询未建模条件；按参考手册和 `py32f415_hal_uart.h` 核对。
- 本包没有配置投影或波特率计算。
