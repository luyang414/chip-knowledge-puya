# NVIC 共享资源

- 数据：`devices/<料号>/nvic.json` 的 `vectors`，键为 IRQ 名，值为 `number`、`label`、`instances`
- 来源：SDK `Templates/PY32F415xx_Templates/MDK-ARM/startup_py32f415xx.s` 的向量顺序

## 使用要点

- 编号以启动文件为准。模板 `nvic.cjs` 中 `PVD_IRQn` 与 `TAMPER_IRQn` 的顺序与实际相反；本包已按启动文件编号（PVD=1、TAMPER=2），并在 `sourceConflicts` 记录。
- 一个向量可由多个实例共享。F415 中只有 DMA 通道向量带 `DMA` 与 `DMA_ChannelN` 两个实例别名；外设向量各自独立。
- 使能中断时同时配置优先级和 `HAL_NVIC_EnableIRQ`，并在启动文件的 weak handler 之外实现对应 `*_IRQHandler`。
- `EXTI9_5_IRQn`、`EXTI15_10_IRQn` 分别覆盖多条 EXTI 线，处理函数内需按挂起位分派。

## 核对

用 `nvic` 查询实例或 DMA 通道，确认 `number`、`label` 与 `instances`；工程已有中断占用时一并核对抢占优先级。
