# 系统与共享资源

先确认当前工程的 SDK、构建目标以及已接入的组件，再通过各自的配置入口取证。

基础包不提供中间件专项。`coverage` 的 `data.middleware` 为空，`parameters`、`guide` 对 `USB_DEVICE`、`FreeRTOS` 等组件返回 `not_covered`；需要时按工程 SDK 例程和手册另行核对。

## 系统时基与共享资源

调整时基先检查当前 `HAL_InitTick` 与已有定时器分派。切换为 TIM 时，用 `instances` 和 `nvic` 核对实例、占用及共享中断。TIM6 的向量与 LPTIM、DAC 共用。

RCC、GPIO、NVIC、DMA 的共享资源指南位于 `references/knowledge/ips/_shared/`。用 `read_skill` 读取所需文件。
