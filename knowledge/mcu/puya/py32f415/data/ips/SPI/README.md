# SPI 专项

- 实例：`SPI1`（`PCLK2`）、`SPI2`（`PCLK1`）
- 资料：参考手册 V0.5 第 26 章；SDK `py32f415_hal_spi.h`；例程 `Projects/PY32F415-STK/Example/SPI/`
- 门控：`RCC_APBENR3.SPI1EN` / `SPI2EN`；中断 `SPI1_IRQn`、`SPI2_IRQn`；DMA `SPIx_RX` / `SPIx_TX`

## 参数（profile `3.0`）

`Mode`、`NSSMode`、`FirstBit`、`DataSize`、`FrameFormat`、`BaudRatePrescaler`、`CLKPolarity`、`CLKPhase`、`SampleSelect`、`CRCCalculation`。

## 要点

- `Mode` 区分主机、从机与单线/双线变体；引脚按 `pins` 查询，信号为 `SCK`、`MISO`、`MOSI`、`NSS`。
- `NSSMode` 只有硬件 NSS 才占用 NSS 引脚；软件 NSS 不占用。
- SCK 频率由 PCLK 和 `BaudRatePrescaler` 决定，用 `rcc` 先求总线频率。
- `FrameFormat` 对应 SDK 的 `TIMode`（Motorola/TI 帧格式）。

## 缺口

- `NSSMode` 与 `CRCPolynomial` 的条件/范围未完整建模；按参考手册与 `py32f415_hal_spi.h` 核对。
