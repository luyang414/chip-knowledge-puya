---
name: kb-mcu-puya-py32f415
description: >-
  用于普冉 PY32F415 系列的料号与封装、引脚复用、时钟树与 RCC 门控、中断向量、DMA 请求、外设参数配置和基础工程资料查询。
metadata:
  keywords: [PY32F415, Puya, 普冉, 外设配置, 引脚复用, 时钟树, RCC, NVIC, DMA, GPIO, LQFP48, UART, ADC, SPI, I2C, TIM, COMP, OPA, DAC, LPTIM, BKP, IWDG, WWDG, CRC, PWR, VREFBUF, HAL]
---

# 普冉 PY32F415 系列外设配置与工程接入

先核对当前绑定的完整料号、封装和包版本。当前只登记 `PY32F415C1BTH / LQFP48`。新建工程先核对[工程资料](references/project/README.md)，再用 `read_skill` 读取 `firmware-workflow` 的 `references/project-create.md`。分析或修改既有工程的外设时，读取 `firmware-workflow` 的 `references/peripheral-integration.md` 执行通用流程。本系列的 SDK 与工具链差异见[代码接入](references/code-integration.md)。

资源查询返回芯片可用选项。实际 pad 的占用和连接由工程与板图核对。

## 按任务取证

| 任务 | 先做什么 |
| --- | --- |
| 查料号、封装和芯片规格 | 用 `info`。封装不同则完整料号不同，不要只凭系列名推断。 |
| 点灯或按键，板上接线未知 | 先看工程是否有板级定义。缺信息时直接问实际引脚和所需极性，跳过候选枚举。拿到实际引脚后查一次 `pin`，把实际引脚填入 `pad`，再核对工程占用。 |
| 查外设信号对应的引脚 | 用 `pins` 带上实际 `instance` 和所需 `signals`，例如 `UART1`、`["TX","RX"]`。按工程和板图确定可用候选。 |
| 核对参数与共享资源 | 单项用 `parameters`，或按实例查 `nvic`、`dma`、`rcc`。需要一次取回多项资源时用 `resolve`。 |
| 查外设特有约束 | 用 `guide` 查当前实例，按返回路径读专项页。没有专项页时返回 `not_covered`，继续查 SDK 和手册。 |
| 核对中断和 DMA | 用 `nvic` 查实例或 DMA 通道的向量，用 `dma` 查方向、请求和通道候选。 |
| 核对门控和工作时钟 | 用 `rcc`。只查结构和门控时传 `includeFrequency: false`；要频率时传工程 `clock.values`。 |
| 核对 SDK 用法 | 以当前工程的 SDK 和库类型为准，优先查当前外设及工作模式的例程，再核对 HAL API。硬件行为有疑问时查[手册与 SDK](references/vendor-sources.md)。 |

## MCU Studio 查询和引用

每次 `knowledge_query` 的 `request` 都必填 `packageId: "puya.py32f415"`、本轮绑定版本 `packageVersion`、完整料号 `device`、封装 `package`，再填 `action` 和它需要的字段。需要字段和状态详情时，用 `read_skill` 的 `name: "kb-mcu-puya-py32f415"`、`path: "references/query-contract.md"` 打开[查询协议](references/query-contract.md)。用同一方式打开此入口列出的其他参考。手册和 SDK 的读取路径见来源指引。

`guide` 或 `resolve.data.resources.guide` 返回的 `ips/…` 以 `references/knowledge/` 为基准。例如返回 `ips/UART/README.md`，用本 Skill 的名称及 `path: "references/knowledge/ips/UART/README.md"` 读取。`ips/_shared/` 下的资源指南也按这个规则读取。

查看所需回执的 `status`、`selectionStatus` 和 `missing`。系列基础包的专项查询会返回 `not_covered`，可继续查看 SDK 和手册。带有专项覆盖的包可查阅[参数配置](references/parameter-config.md)。

## 边界

本 Skill 只覆盖 `puya.py32f415` 知识包声明的料号、封装、外设实例和 SDK 范围。其他系列、其他厂商和知识包制作脚本不在本 Skill 内处理；遇到这些请求先说明边界和缺口。
