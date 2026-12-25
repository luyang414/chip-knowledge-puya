# ADC 专项

- 实例：`ADC1`、`ADC2`
- 资料：参考手册 V0.5 第 13 章；SDK `py32f415_hal_adc.h`、`py32f415_hal_adc_ex.h`；例程 `Projects/PY32F415-STK/Example/ADC/`
- 时钟：`ADC_CLK`；异步源由 `ADC_SEL` 选择，经 `ADC_DIV` 分频；同步源为 `PCLK2 / ADC_PCLK_DIV`
- 门控：`RCC_APBENR4.ADC1EN` / `ADC2EN`；中断 `ADC1_IRQn`、`ADC2_IRQn`

## 参数（profile `8.2/ui/ADC1` 与 `8.2/ui/ADC2`）

- 外部通道 `IN0`–`IN9`（按封装裁剪）。
- 内部通道不同：ADC1 为 `IN_VREFINT`、`IN_DAC1`、`IN_OPA1`–`IN_OPA4`、`IN_BUF_OUT`；ADC2 为 `IN_VREFBUF`、`IN_VCCA`、`IN_DAC2`、`IN_OPA1`–`IN_OPA4`。
- 常规组：`Resolution`、`DataAlign`、`ContinuousConvMode`、`DiscontinuousConvMode`、`NbrOfConversion`、`RegularSamplingTime1..16`、`Offset1..16`、`ExternalTrigConv`。
- 注入组：`EnableInjectedConversions`、`InjectedNbrOfConversion`、`InjectedSamplingTime1..4`、`ExternalTrigInjecConv`。
- 其它：`DualMode`、`OversamplingMode`、`VrefBuffer`、三组模拟看门狗、`CaliBrationNumber`。

## 要点

- 一次只能选一个外部通道作为规则组的第 1 个 rank；多通道扫描要按参考手册的规则序列核对 rank 顺序。
- 采样时间以 ADC 时钟周期计；总转换时间需先由 `rcc` 求出 ADC_CLK。
- 校准应先于转换（SDK 例程 `HAL_ADCEx_Calibration_Start`）。
- ADC1/ADC2 的内部通道集合不同，不要互相套用。

## 缺口

- 内部通道与封装的适用条件由模板动态判断，查询未建模条件。
- 本包没有 ADC 配置投影或转换时间计算。
