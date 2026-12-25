# VREFBUF 专项

- 实例：`VREFBUF`（全局单例）
- 资料：参考手册 V0.5 第 15 章；SDK `py32f4xx_hal.h` / `py32f415_hal.c`；门控 `RCC_APBENR4.VREFBUFEN`
- 输出：`PA4`（`VREFBUF_OUT`），需外接 1 µF 电容，且不能再作普通 IO

## 参数（profile `1.0`）

`Activated`、`VoltageScale`。

## 要点

- 五档输出：1.024 V、2.048 V、2.5 V、2.9 V、4.096 V（`VREFBUF_VOLTAGE_SCALE0..4`）。
- 必须先选档位再使能；输出稳定前不要启动 ADC/DAC/OPA 的参考依赖。
- ADC 的 `VrefBuffer`、DAC 的 `VrefSelect`、OPA 的 `VoltageRefer` 只是各自的选择位，真正使能由本实例负责。
- 消费者选了 VREFBUF 但本实例未使能时，模板的 `pre.cjs` 会报错。

## 缺口

- 工作电压必须高于所选输出档位；具体裕量见数据手册电气参数，本包未建模。
