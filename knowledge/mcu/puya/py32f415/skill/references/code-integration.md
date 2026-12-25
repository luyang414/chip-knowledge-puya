# PY32F415 外设代码接入参考

通用流程读取 `firmware-workflow` 的 `references/peripheral-integration.md`。本页用于核对本系列的查询、SDK 与构建差异。

## 查询与资源

- 用 `resolve` 核对实例选值和共享资源，按结果补查。查询时钟频率时，将工程实际 `clock.values` 传给 `rcc`。
- GPIO 的 pad 和 AF 使用该料号及封装的 `pins` 查询结果。需要确认 DMA 请求、共享 IRQ 或外设工作时钟时，沿[查询协议](query-contract.md)打开相关资源与证据。
- 基础包没有外设参数目录，`guide`、`parameters`、`peripheral_config` 对多数实例返回 `not_covered`；先用 `instances`、`pins`、`nvic`、`dma`、`rcc` 和 SDK 头文件取证。

## SDK 与驱动

- 本系列 SDK 只提供 HAL 驱动（`PY32F415_HAL_Driver`），系列 `firmware` 为 `HAL`。UART 使用 `py32f415_hal_uart.{h,c}` 与 `HAL_UART_MODULE_ENABLED`。
- SDK 只有 `py32f415_ll_adc.h`、`py32f415_ll_exti.h` 两个 LL 头文件，没有完整 LL 驱动 API；不要按 F0 系列的 LL 用法生成代码。
- 对照当前工程 SDK 版本、外设模式与库类型选择例程。SDK V0.5.1 的 HAL 目录见[手册与 SDK](vendor-sources.md#sdk)。移植厂商例程的 `APP_ErrorHandler` 时接到项目现有的错误处理入口。

## MDK 检查参数示例

以下以 PY32F415 的 HAL UART 工程为例。将 `<firmware-workflow-dir>` 指向已加载的 `firmware-workflow` Skill 目录，并按实际工程替换工程文件、构建目标和初始化函数。

```console
python -B <firmware-workflow-dir>/scripts/check_peripheral.py --workspace . --project MDK-ARM/example.uvprojx --target example --check-ide --module uart:Studio_UART1_Init --hal-config Core/INC/py32f415_hal_conf.h --hal-module HAL_UART_MODULE_ENABLED --driver Drivers/PY32F415_HAL_Driver/Src/py32f415_hal_uart.c
```
