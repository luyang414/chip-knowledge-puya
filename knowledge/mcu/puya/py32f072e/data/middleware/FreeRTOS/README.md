# FreeRTOS

用 `parameters(instance=FreeRTOS)` 查工程级设置。包内 FreeRTOS 版本为 10.5.1，见 SDK 的 `Middlewares/Third_Party/FreeRTOS/Source/include/task.h`。

| 参数 | SDK 对应位置 |
| --- | --- |
| `TickRateHz` | `FreeRTOSConfig.h` 的 `configTICK_RATE_HZ`，单位 Hz |
| `HeapSizeBytes` | `configTOTAL_HEAP_SIZE`，用于采用该宏的堆实现，单位字节 |
| `TaskStackDepth` | `xTaskCreate()` 的栈深度，单位为 `StackType_t` 元素个数 |
| `MaxPriorities` | `configMAX_PRIORITIES`，合法优先级从 0 到该值减 1 |

包内例程相对于 SDK 根位于 `Projects/PY32F072E-STK/Applications/FreeRTOS/`。从 `FreeRTOS_Task` 开始，按任务需要查看 `FreeRTOS_Queue`、`FreeRTOS_Semaphore`、`FreeRTOS_Notify` 或 `FreeRTOS_EventGroup`。

1. 核对当前目标的内核源文件、Cortex-M0/M0+ 移植层、堆实现、`FreeRTOSConfig.h` 和 include。`FreeRTOS_Task` 的 MDK 工程使用 `RVDS/ARM_CM0` 与 `heap_4.c`。按实际 RAM、任务需求与工具链选用对应配置。
2. 通过工程的任务入口创建任务，再调用 `vTaskStartScheduler()`。已有调度器的工程沿用现有启动入口。
3. 核对 SVC、PendSV、SysTick 与 HAL tick 的归属。`FreeRTOS_Task` 在调度器启动后由 SysTick 调用 `xPortSysTickHandler()`，HAL tick 使用 `py32f072e_hal_timebase_tim.c` 的 TIM14。按当前工程确认定时器和中断占用。ISR 使用适用的 `FromISR` API 和端口允许的优先级。
4. 按当前目标编译并验证调度和本次任务功能。依据运行结果核对任务栈余量、堆占用与 tick。
