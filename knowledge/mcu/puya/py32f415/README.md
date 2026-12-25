# PY32F415 系列知识包

本系列当前登记 `PY32F415C1BTH / LQFP48`。基础包包含 22 项产品规格、48 个封装位置、509 项数值 AF、实例 RCC 门控、NVIC 向量、DMA 请求、时钟树和工程 profile。常规构建还包含 UART、ADC、SPI、I2C、TIM、COMP、OPA、DAC、LPTIM、BKP、VREFBUF、IWDG、WWDG、CRC、PWR 的参数目录和专项指南。`peripheral_config`、`peripheral_fields` 和 `calculate` 尚未声明。

已提供 `info`、`instances`、`pin`、`pins`、`parameters`、`nvic`、`dma`、`rcc`、`resolve` 和 `coverage`。当前登记 29 个外设实例（15 类外设）。知识包分发标记为 `local_only`；工程模板归档沿用 `template.json` 的 `distributable` 标记。时钟与门控说明见 [RCC 指南](data/ips/_shared/RCC.md)，覆盖与缺口见[覆盖清单](data/coverage.json)，工程 profile 见 [PY32F415.json](data/project/profiles/PY32F415.json)。

## 资料输入

| 输入 | 版本 | 位置 |
| --- | --- | --- |
| 数据手册 | V0.2pre | `<原厂资料根>/datasheet` |
| 参考手册 | V0.5 | `<原厂资料根>/reference` |
| SDK | 0.5.1 | `<原厂资料根>/sdk/PY32F415_Firmware_V0.5.1` |

原件和 SDK 留在 Git 外。`knowledge:prepare` 用 Python 3 从 DOCX 正文和表格生成 `chunks.jsonl`，并复制登记的原件和 SDK。[sources.json](sources.json) 固定原件、SDK 文件树与片段集摘要。从旧整理资料迁移时，重新运行准备命令并指定新目录。

```powershell
$raw = '<PY32F415 原厂资料目录>'
$sources = 'build/sources/py32f415'
pnpm knowledge:prepare --series mcu/puya/py32f415 --sources-root $raw --out $sources
```

## 构建与查询

```powershell
pnpm knowledge:build --series mcu/puya/py32f415 --sources-root $sources
pnpm knowledge:verify --series mcu/puya/py32f415
pnpm knowledge:test --series mcu/puya/py32f415
```

构建默认写入 `build/knowledge-skills/kb-mcu-puya-py32f415/`。从成品目录查询：

```powershell
$SkillRoot = 'build/knowledge-skills/kb-mcu-puya-py32f415'
$Version = (Get-Content (Join-Path $SkillRoot 'manifest.json') -Raw | ConvertFrom-Json).version
$request = @{packageId='puya.py32f415'; packageVersion=$Version; device='PY32F415C1BTH'; package='LQFP48'; action='instances'} | ConvertTo-Json -Compress
node (Join-Path $SkillRoot 'query.cjs') --request $request
```

## 复验

`pnpm knowledge:test` 核对时钟结构、总线/定时器/ADC 频率、缺输入与上限、料号绑定、引脚复用、NVIC 编号、DMA 请求、RCC 门控、参数目录和覆盖状态。`pnpm knowledge:verify` 另核对发布清单、来源摘要、证据定位和逐文件哈希。

## 系列复核与本地预览

系列解析入口需要 Python 3 和 `openpyxl`。它从 XLSX 读取产品规格、脚位和数值 AF，通过 SDK 头文件、启动文件、示例工程和随附设备包交叉核对共享资源及 profile。时钟拓扑由系列适配维护，解析结果附参考手册定位，构建时逐节点对账。

```powershell
$raw = '<PY32F415 原厂资料目录>'
$series = 'mcu/puya/py32f415'
$run = 'build/f415-review-001'
$candidate = Join-Path $run 'candidate/kb-mcu-puya-py32f415'
$release = Join-Path $run 'preview-release'
pnpm knowledge:prepare --series $series --sources-root $raw --out build/sources/py32f415
pnpm knowledge:parse --series $series --scope series --preview --sources-root $raw --run-dir $run
pnpm knowledge:build --series $series --scope series --run-dir $run --sources-root build/sources/py32f415
pnpm knowledge:verify --series $series --scope series --skill-dir $candidate
node tools/vendor-knowledge/review.mjs --series $series --run-dir $run
node tools/build/pack-release.mjs --series $series --scope series --preview --skill-dir $candidate --review-run $run --out $release
```

运行 `pnpm review:serve`，打开复核命令输出的批次链接。预览归档回执记录 `reviewStatus: preview` 与归档摘要。正式归档需按[系列基础包流程](../../../../.agents/skills/produce-mcu-knowledge/references/series-foundation.md)取得覆盖基准与候选批次的维护者签名。

## 已记录的差异

- NVIC：厂商模板的 TAMPER/PVD 顺序与启动文件相反；本包按启动文件编号（PVD=1、TAMPER=2）并在 `nvic.json` 记录冲突。
- LSI：参考手册写 32.768 kHz，时钟画布默认 40000 Hz；本包取参考手册值。
- 时钟节点尚未绑定 RCC 寄存器字段编码，档位以画布档位 ID 表示。
- 工程模板已登记 `PY32F415C1BTH / LQFP48 / HAL / MDK-ARM`。SDK 示例工程声明设备包 1.0.11，生成 profile 使用 SDK 随附并核对过器件与内存的 1.0.13。

[厂商制作指南](../../../../docs/vendor-production.md) · [外设参考库](../../../../references/peripherals/README.md)
