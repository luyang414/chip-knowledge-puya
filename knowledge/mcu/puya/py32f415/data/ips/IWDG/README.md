# IWDG 专项

- 实例：`IWDG`
- 资料：参考手册 V0.5 第 24 章；SDK `py32f415_hal_iwdg.h`；例程 `Projects/PY32F415-STK/Example/IWDG/IWDG_Reset`
- 时钟：`LSI`（无 RCC 门控）；无中断、无 DMA

## 参数（profile `1.0`）

`Activated`、`Prescaler`、`Reload`。

## 要点

- 超时 = `Reload × Prescaler / LSI`；LSI 频率见 `clock.json`（32.768 kHz，实际有偏差）。
- 使能后只能由复位停止；调试时注意调试器冻结位。
- 喂狗周期必须小于最短超时，并给中断/高优先级代码留余量。

## 缺口

- 未映射 LSI 的实际容差；数据手册电气参数为准。
