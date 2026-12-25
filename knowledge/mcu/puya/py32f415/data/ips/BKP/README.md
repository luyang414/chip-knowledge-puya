# BKP 专项

- 实例：`BKP`
- 资料：参考手册 V0.5 第 23 章；SDK `py32f415_hal_bkp.h`；例程 `Projects/PY32F415-STK/Example/BKP/BKP_Tamper_IT`
- 时钟：`PCLK1`；中断 `TAMPER_IRQn`

## 参数（profile `1.0/BKP`）

`Activated`、`TamperEnable`、`TamperTrigger`。

## 要点

- TAMPER 引脚为 `PB8`（`BKP_TAMPER`）。触发会清除全部备份寄存器。
- `TamperEnable` 后由 `TamperTrigger` 选择边沿；中断路径需同时使能 `TAMPER_IRQn`，否则生成轮询路径。
- 备份寄存器 `DR0`–`DR4` 的读写由应用代码完成，模板不生成 `BKUPWrite`。
- 使能侵入检测前先开启 BKP/PWR 时钟和 LSI（参考手册要求）。

## 缺口

- `TamperEnable` 与 `TamperTrigger` 的可见条件未建模。
