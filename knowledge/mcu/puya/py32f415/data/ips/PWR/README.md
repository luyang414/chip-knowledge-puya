# PWR 专项

- 实例：`PWR`
- 资料：参考手册 V0.5 第 5 章；SDK `py32f415_hal_pwr.h`、`py32f415_hal_pwr_ex.h`；例程 `Projects/PY32F415-STK/Example/PWR/`
- 时钟：`PCLK1`；门控 `RCC_APBENR4.PWREN`；PVD 中断 `PVD_IRQn`

## 参数（profile `4.0-f415`）

`Activated`、`PVD_Enabled`、`WAKEUP1`–`WAKEUP4`、`Mode`、`Filter`、`Level`、`MR`、`StopFlashDelay`、`StandbyMrReadyDelay`、`HsiOnMode`。

## 要点

- 唤醒引脚：`WKUP1=PB8`、`WKUP2=PA0`、`WKUP3=PA4`、`WKUP4=PB12`。
- PVD 属于 PWR 实例，没有独立 PVD 外设；PVD 电平、滤波和模式都在这里配置。
- 低功耗模式（Sleep/Stop/Standby）由 `Mode` 选择，进入前核对时钟、唤醒源和 SRAM 保持。
- PVD 触发经 EXTI 16，需使能 `PVD_IRQn`。

## 缺口

- 未验证各低功耗模式的实际电流与唤醒时间；需实板和 SDK 例程。
