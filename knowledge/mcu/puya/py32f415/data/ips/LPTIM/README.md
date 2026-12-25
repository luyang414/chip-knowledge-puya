# LPTIM 专项

- 实例：`LPTIM`
- 资料：参考手册 V0.5 第 22 章；SDK `py32f415_hal_lptim.h`；例程 `Projects/PY32F415-STK/Example/LPTIM/LPTIM_Wakeup_{WFE,WFI}`
- 时钟：`LPTIM_CLK`，由 `LPTIM_SEL` 在 `PCLK1`、`LSI`、`HSI` 之间选择；门控 `RCC_APBENR2.LPTIMEN`
- 中断：`LPTIM_IRQn`（经 EXTI 21）；无 DMA

## 参数（profile `4.0/LPTIM`）

`LPTIMMode`、`Waveform`、`ClockPrescaler`、`ClockPolarity`、`ClockSampleTime`、`UpdateMode`、`TriggerSource`、`ActiveEdge`、`SampleTime`、`OutputPolarity`。

## 要点

- 支持内部时钟计数和编码器模式（IN1/IN2、COMP1/COMP2 组合）。
- 触发源可选软件、ETR 引脚、COMP1–3 输出；选 `GPIO` 时自动占用 ETR。
- 时钟源不同会影响可达到的最低功耗与唤醒时间；用 `rcc` 查实际频率。
- 引脚信号为 `IN1`、`IN2`、`ETR`、`OUT`。

## 缺口

- 未验证低功耗模式下的实际唤醒行为。
