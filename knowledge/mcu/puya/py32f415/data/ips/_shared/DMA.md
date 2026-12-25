# DMA 共享资源

- 实例：`DMA`（8 个通道）
- 门控：`RCC_AHBENR1.DMAEN`（`__HAL_RCC_DMA_CLK_ENABLE`）；请求重映射还需 `RCC_APBENR4.SYSCFGEN`
- 数据：`devices/<料号>/dma.json` 的 `channels` 与 `requests`
- 中断：每个通道独立向量 `DMA1_ChannelN_IRQn`（IRQ 12–19）

## 使用要点

- 请求名由外设给出，如 `UART1_RX`、`SPI1_TX`、`ADC1`；先用 `dma` 查询实例与方向，再核对通道占用。
- 同一请求可映射到多个通道；同一通道同一时刻只能服务一个请求。
- 通道中断向量同时带 `DMA` 与 `DMA_ChannelN` 实例别名，`nvic` 查询两种写法都能命中。
- HAL 句柄字段（`hdmatx`/`hdmarx`）随请求返回，初始化时按回执填。
- F415 SDK 没有 LL DMA 驱动，回执不提供 `ll` 重映射符号；重映射通过 `SYSCFG` 寄存器完成。

## 核对

传 `channel` 和 `occupiedChannels` 检查冲突；只在已检查工程代码、确认没有其它占用时传空数组。
