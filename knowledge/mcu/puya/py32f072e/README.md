# PY32F072E 外设知识包

知识包覆盖四个料号的 20 类外设。可以查询实际实例、参数、封装引脚、NVIC、DMA、RCC 和专项指南，资源是否适用取决于实例。QFN32 配置没有 OPA3，COMP3 输入也按该封装裁剪。精确料号见[包清单](data/manifest.json)。

USART、ADC、SPI、I2C、TIM 提供参数与资源查询。其余 15 类提供实例、静态参数和适用的资源查询。复杂模式的条件和范围按查询提示核对参考手册与 SDK。模式覆盖和验证边界见[覆盖清单](data/coverage.json)。`coverage` 的 `data.middleware` 列出 USB 设备栈和 FreeRTOS 的 SDK 例程。两者各有 `parameters` 与 `guide` 入口，接入步骤见 [USB_DEVICE](data/middleware/USB_DEVICE/README.md) 和 [FreeRTOS](data/middleware/FreeRTOS/README.md)。

## 打包并调用

在仓库根目录构建标准知识包，再从成品目录运行查询。

```powershell
$raw = '<PY32F072E 原厂资料目录>'
$sources = 'build/sources/py32f072e'
pnpm knowledge:prepare --series mcu/puya/py32f072e --sources-root $raw --out $sources
pnpm knowledge:build --series mcu/puya/py32f072e --sources-root $sources
pnpm knowledge:verify --series mcu/puya/py32f072e
$SkillRoot = 'build/knowledge-skills/kb-mcu-puya-py32f072e'
$Version = (Get-Content (Join-Path $SkillRoot 'manifest.json') -Raw | ConvertFrom-Json).version
$request = @{packageId='puya.py32f072e'; packageVersion=$Version; device='PY32F072R1BT7-E'; package='LQFP64'; action='resolve'; instance='CAN1'} | ConvertTo-Json -Compress
node (Join-Path $SkillRoot 'query.cjs') --request $request
```

构建时由 `tools/pack/pack-knowledge-skill.cjs` 生成带 `skill_id`、`target`、`files[]` 和 `content_fingerprint` 的包清单。制作和安装规则见[厂商制作指南](../../../../docs/vendor-production.md)。

主入口编排确认目标、查询和按需阅读。参数、代码接入和查询参考在 `references/`，原有 JSON、资源指南和外设专项文档在 `references/knowledge/`。脚本可使用本机 Node.js 直接运行。

随包的厂商资料包括原始 PDF、从 PDF 分页提取的 `chunks.jsonl` 和 SDK 1.1.2。准备命令使用 Python 3 和 PyMuPDF `1.28.0`，并按 [sources.json](sources.json) 核对摘要。旧缓存由准备命令按原件重新生成，新整理资料使用新目录。成品的资料入口见[手册与 SDK](skill/references/vendor-sources.md)。

- [主流程](skill/SKILL.md) · [参数配置](skill/references/parameter-config.md) · [代码接入](skill/references/code-integration.md) · [新建工程](skill/references/project/README.md) · [查询协议](skill/references/query-contract.md) · [手册与 SDK](skill/references/vendor-sources.md)
- [外设目录及指南路径](data/manifest.json) · [时钟树](data/clock.json) · [工程 profile](data/project/profiles/PY32F072E.json) · [RCC 指南](data/ips/_shared/RCC.md)

## 复验

```powershell
pnpm knowledge:test --series mcu/puya/py32f072e
```

测试核对四个料号的实例、引脚、中断、DMA 请求及参数判例。专项指南中的 SDK 例程是实施参考，固件编译与板上行为需按实际工程验证。

[厂商制作指南](../../../../docs/vendor-production.md) · [外设参考库](../../../../references/peripherals/README.md)
