---
name: kb-mcu-puya-py32f072e
description: >-
  用于普冉 PY32F072E 系列的引脚复用、时钟与外设配置、PWM 和 ADC 时序计算、HAL 或 LL 代码接入，以及 USB 设备类和 FreeRTOS 接入。
metadata:
  keywords: [PY32F072E, Puya, 普冉, 外设配置, 引脚复用, 时钟树, RCC, NVIC, DMA, GPIO, 点灯, USART, ADC, SPI, I2C, TIM, USB, CDC, FreeRTOS, HAL, LL, 已有工程]
---

# 普冉 PY32F072E 系列外设配置与工程接入

先核对当前绑定的完整料号、封装和包版本。新建工程先核对[工程资料](references/project/README.md)，再用 `read_skill` 读取 `firmware-workflow` 的 `references/project-create.md`。分析或修改既有工程的外设时，用 `read_skill` 读取 `firmware-workflow` 的 `references/peripheral-integration.md` 执行通用流程。本系列的 SDK、资源与工具链差异见[代码接入](references/code-integration.md)。

资源查询返回芯片可用选项。实际 pad 的占用和连接由工程与板图核对。

## 按任务取证

| 任务 | 先做什么 |
| --- | --- |
| 点灯或按键，板上接线未知 | 先看工程是否有板级定义。缺信息时直接问实际引脚和所需极性，跳过候选枚举。拿到实际引脚后按下方查询契约查一次 `pin`，把实际引脚填入 `pad`，再核对工程占用。 |
| 查外设信号对应的引脚 | 用 `pins` 带上实际 `instance` 和所需 `signals`，例如 `TIM14`、`["CH1"]`。按工程和板图确定可用的候选。 |
| 核对参数与共享资源 | 单项用对应查询。需要多个资源时可用 `resolve` 一次取回，复用其中已返回的参数、引脚、NVIC、DMA 和 RCC 信息，按缺项补查。ADC1、TIM14 的已核对模式可查 `peripheral_config`。 |
| 按频率、占空比或采样时间配置外设 | 从工程确认实际时钟配置，用 `rcc` 求外设输入时钟，再按[计算契约](references/query-contract.md#外设计算)调用 `calculate`。用 `coverage` 查看支持的实例和模式。 |
| 查外设特有约束 | 用 `guide` 查当前实例，按返回路径读专项页。 |
| 接入 USB 设备类或 FreeRTOS | 分别用 `parameters`、`guide` 查 `USB_DEVICE` 或 `FreeRTOS`。例程见 `coverage.data.middleware` 和[系统与中间件](references/system-and-middleware.md)。USB 引脚、时钟和 IRQ 查询使用实例 `USB`。 |
| 核对 SDK 用法 | 以当前工程的 SDK 和库类型为准，优先查当前外设及工作模式的例程，再核对 HAL/LL API。硬件行为有疑问时查[手册与 SDK](references/vendor-sources.md)。 |

## MCU Studio 查询和引用

每次 `knowledge_query` 的 `request` 都必填 `packageId: "puya.py32f072e"`、本轮绑定版本 `packageVersion`、完整料号 `device`、封装 `package`，再填 `action` 和它需要的字段。需要字段和状态详情时，用 `read_skill` 的 `name: "kb-mcu-puya-py32f072e"`、`path: "references/query-contract.md"` 打开[查询协议](references/query-contract.md)。用同一方式打开此入口列出的其他参考。手册和 SDK 的读取路径见来源指引。

`guide` 或 `resolve.data.resources.guide` 返回的 `ips/…`、`middleware/…` 以 `references/knowledge/` 为基准。例如返回 `ips/USART/README.md`，用本 Skill 的名称及 `path: "references/knowledge/ips/USART/README.md"` 读取。`ips/_shared/` 下的资源指南也按这个规则读取。

查看所需回执的 `status`、`selectionStatus` 和 `missing`。配置项和联动关系见[参数配置](references/parameter-config.md)。
