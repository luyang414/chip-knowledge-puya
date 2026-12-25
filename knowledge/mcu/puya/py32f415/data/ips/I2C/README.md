# I2C 专项

- 实例：`I2C1`
- 资料：参考手册 V0.5 第 27 章；SDK `py32f415_hal_i2c.h`、`py32f415_hal_i2c_ex.h`；例程 `Projects/PY32F415-STK/Example/I2C/`
- 时钟：`PCLK1`；门控 `RCC_APBENR3.I2C1EN`；中断 `I2C1_EV_IRQn`、`I2C1_ER_IRQn`；DMA `I2C1_RX` / `I2C1_TX`

## 参数（profile `4.0/I2C1`）

`Mode`、`I2CSpeedMode`、`ClockSpeed`、`DutyCycle`、`DataHoldTimeSel`、`GeneralCallMode`、`NoStretchMode`、`TypeAcknowledge`、`AddressingMode`、`OwnAddress1`、`DualAddressMode`、`OwnAddress2`、`OwnAddress2Masks`、`TripleAddressMode`、`OwnAddress3`。

## 要点

- `OwnAddress1/2/3` 是本机从机地址，不是主机要访问的目标器件地址。
- `I2CSpeedMode` 的 Fast Plus 需要 PCLK ≥ 16 MHz，用 `rcc` 核对实际频率。
- 引脚信号为 `SCL`、`SDA`、`SMBA`（如封装提供）。
- 默认关闭双地址/三地址模式，避免从机误响应保留地址。

## 缺口

- `TypeAcknowledge` 等字段的可见条件未建模。
- 未验证中断/DMA 传输流程和总线时序；需按 SDK 例程与实板复核。
