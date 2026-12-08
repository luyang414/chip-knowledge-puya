# PY32F072E 外设代码接入参考

通用流程读取 `firmware-workflow` 的 `references/peripheral-integration.md`。本页用于核对本系列的查询、SDK 与构建差异。

## 查询与资源

- 用 `resolve` 核对实例选值和共享资源，按结果补查。查询时钟频率时，将工程实际 `clock.values` 传给 `rcc`。ADC1 和 TIM14 的模式范围见[试验摘要](query-contract.md#外设配置试验)。
- GPIO 的 pad 和 AF 使用该料号及封装的 `pins` 查询结果。需要确认 DMA 请求、共享 IRQ 或外设工作时钟时，沿[查询协议](query-contract.md)打开相关资源与证据。
- 用 `guide` 获取该实例的专项页，按需核对模式、校准、时基和接入注意事项。

## SDK 与驱动

- HAL 按系列 profile 的模块清单确认宏、头文件和驱动源。F072E 的 USART 异步使用 `py32f072e_hal_uart.{h,c}` 与 `HAL_UART_MODULE_ENABLED`，同步使用 `py32f072e_hal_usart.{h,c}` 与 `HAL_USART_MODULE_ENABLED`。
- LL 的内联接口与完整驱动 API 由 SDK 头文件区分。使用 `LL_TIM_Init` 等完整 LL 驱动 API 时，把对应驱动源加入实际目标，并设置 `USE_FULL_LL_DRIVER`。HAL 工程调用 LL 时保留 `USE_HAL_DRIVER`。
- 对照当前工程 SDK 版本、外设模式与库类型选择例程。SDK 1.1.2 的 HAL 与 LL 目录见[手册与 SDK](vendor-sources.md#sdk)。移植厂商例程的 `APP_ErrorHandler` 时接到项目现有的错误处理入口。

## MDK 检查参数示例

以下以 PY32F072E 的 HAL USART 工程为例。将 `<firmware-workflow-dir>` 指向已加载的 `firmware-workflow` Skill 目录，并按实际工程替换工程文件、构建目标和初始化函数。

```console
python -B <firmware-workflow-dir>/scripts/check_peripheral.py --workspace . --project MDK-ARM/example.uvprojx --target example --check-ide --module usart:Studio_USART1_Init --hal-config Core/INC/py32f072e_hal_conf.h --hal-module HAL_UART_MODULE_ENABLED --driver Drivers/PY32F072E_HAL_Driver/Src/py32f072e_hal_uart.c
```

使用完整 LL 驱动 API 时可传 `--require-define USE_FULL_LL_DRIVER`。EWARM 等其他构建目标使用它们自己的工程登记与构建入口。
