# WWDG 专项

- 实例：`WWDG`
- 资料：参考手册 V0.5 第 25 章；SDK `py32f415_hal_wwdg.h`；例程 `Projects/PY32F415-STK/Example/WWDG/WWDG_IT`、`WWDG_Window`
- 时钟：`PCLK1`；门控 `RCC_APBENR2.WWDGEN`；中断 `WWDG_IRQn`

## 参数（profile `1.0`）

`Activated`、`Prescaler`、`WindowValue`、`Counter`、`EWIMode`。

## 要点

- 计数器必须在窗口内喂狗：早于窗口上限或晚于计数器下界都会复位。
- `EWIMode` 使能提前唤醒中断，中断里可做最后一次喂狗。
- 窗口与超时都按 PCLK1 计算，先用 `rcc` 求实际频率。

## 缺口

- 未做时序边界验证。
