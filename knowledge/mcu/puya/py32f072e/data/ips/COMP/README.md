# COMP1 / COMP2 / COMP3

用 `parameters` 查看该实例的正负输入源，区分外部引脚和内部 DAC、OPA、参考电压路径。选择外部输出时再核对 `OUT` 引脚与当前占用。

SDK 1.1.2 的例程相对于 `Projects/PY32F072E-STK/`。对照 `Example/COMP/COMP_CompareGpioVsVrefint_Polling` 或 `Example/COMP/COMP_CompareGpioVsVrefint_IT`。参考电压来源和分压组合按当前输入选择、SDK 头文件及参考手册核对。中断与 ADC 共用 `ADC_COMP_IRQn`。
