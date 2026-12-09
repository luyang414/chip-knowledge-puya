# 系统与中间件

先确认当前工程的 SDK、构建目标以及已接入的组件，再通过各自的配置入口取证。

| 事项 | 入口 |
| --- | --- |
| USB 设备栈 | `parameters(instance=USB_DEVICE)` 查看设备类，`guide(instance=USB_DEVICE)` 打开 [USB_DEVICE 专项指南](../../data/middleware/USB_DEVICE/README.md) |
| FreeRTOS | `parameters(instance=FreeRTOS)` 查看内核和任务参数，`guide(instance=FreeRTOS)` 打开 [FreeRTOS 专项指南](../../data/middleware/FreeRTOS/README.md) |
| USB 控制器 | 用 `USB` 实例查 DP/DM、时钟与中断，见 [USB 硬件指南](../../data/ips/USB/README.md) |

`coverage` 的 `data.middleware` 列出每个组件的 SDK 来源、例程和指南。SDK 文件的读取方式见[手册与 SDK](vendor-sources.md)。

## 系统时基与共享资源

调整时基先检查当前 `HAL_InitTick` 与已有定时器分派。切换为 TIM 时，用 `instances` 和 `nvic` 核对实例、占用及共享中断。TIM6 的向量与 LPTIM、DAC 共用。

RCC、GPIO、NVIC、DMA 的共享资源指南位于 `references/knowledge/ips/_shared/`。用 `read_skill` 读取所需文件。
