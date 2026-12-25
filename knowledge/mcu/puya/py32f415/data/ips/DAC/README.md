# DAC 专项

- 实例：`DAC`（两个通道）
- 资料：参考手册 V0.5 第 14 章；SDK `py32f415_hal_dac.h`、`py32f415_hal_dac_ex.h`；例程 `Projects/PY32F415-STK/Example/DAC/DAC_ADC_SingleGeneration`
- 时钟：`PCLK1`；门控 `RCC_APBENR4.DACEN`；中断 `DAC_IRQn`；DMA `DAC1` / `DAC2`

## 参数（profile `6.0`）

`Enable1`、`Enable2`、`VrefSelect`、`Trigger1`、`Trigger2`、`WaveGenerationMode1/2`、`MaximumTriangleAmplitude1/2`、`NoiseAmplitude1/2`。

## 要点

- F415 DAC 没有独立输出引脚；`DAC_OUT1/2` 只到 ADC1/2 内部通道，或经 OPA3/OPA4 输出（见 OPA 指南）。
- `VrefSelect` 选择 VCC 或 VREFBUF；选 VREFBUF 时先配置 VREFBUF。
- 触发源可来自定时器 TRGO 或 EXTI 线 9。
- 波形模式只在对应通道使能后生效。

## 缺口

- `VrefSelect` 的可见/禁用条件未建模。
- 未做输出精度与时序验证。
