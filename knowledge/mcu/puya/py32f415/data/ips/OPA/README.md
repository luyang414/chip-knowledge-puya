# OPA 专项

- 实例：`OPA1`、`OPA2`、`OPA3`、`OPA4`
- 资料：参考手册 V0.5 第 17 章；SDK `py32f415_hal_opa.h`；例程 `Projects/PY32F415-STK/Example/OPA/`
- 时钟：`PCLK2`；门控 `RCC_APBENR4.OPAEN`（四个实例共用）
- 无中断、无 DMA

## 参数（profile `9.0`，OPA3/OPA4 为独立 profile）

`Mode`、`CommonModeVoltage`、`PgaGain`、`VoltageRefer`、`VoltageBias`。

## 要点

- 独立模式、跟随器和 PGA 由 `Mode` 选择；PGA 增益只在 PGA 模式有效。
- OPA3 输出可到 `PA13`，OPA4 输出可到 `PA10`；DAC 内部通道也可作为 OPA 输入。
- 引脚信号为 `INP`、`INN`、`OUT`，按 `pins` 查询。
- `VoltageRefer` 选择 VREFBUF 时，需要先使能 VREFBUF。

## 缺口

- `PgaGain`、`VoltageRefer`、`VoltageBias` 的可见条件未建模。
- 未做模拟性能验证。
