# LPTIM

查询使用实例名 `LPTIM`。编写代码时，以工程 SDK 头文件中的实例符号为准。先通过 `rcc` 查选定的低功耗时钟，再按需求核对单次或连续工作方式。

SDK 1.1.2 的例程相对于 `Projects/PY32F072E-STK/`。对照 `Example/LPTIM/LPTIM_OnceMode_Wakeup_WFI` 检查低功耗唤醒路径。`TIM6_LPTIM1_DAC_IRQn` 同时服务 TIM6、LPTIM 和 DAC。
