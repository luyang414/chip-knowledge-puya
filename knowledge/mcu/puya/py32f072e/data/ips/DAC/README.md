# DAC1

`DAC1` 的输出信号为 `OUT1` 和 `OUT2`。先确认通道、封装引脚和触发源。需要波形或 DMA 时，用查询检查可用选项、请求与共享中断，再对照 SDK。

SDK 1.1.2 的例程相对于 `Projects/PY32F072E-STK/`。从 `Example/DAC/DAC_SingleGeneration` 核对通道初始化与写值。软件触发和定时器触发沿用各自的 SDK 调用顺序。
