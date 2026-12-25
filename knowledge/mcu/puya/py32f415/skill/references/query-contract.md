# 普冉知识包查询

在 MCU Studio 中调用 `knowledge_query({ skill, request })`。`skill` 使用会话快照暴露的 Skill 名，`request` 每次必填 `packageId`、`packageVersion`、`device` 和 `package`。下面假定已知引脚为 PB2，调用前把占位值替换成本轮实际绑定的版本、料号和封装。

```json
{"skill":"kb-mcu-puya-py32f415","request":{"packageId":"puya.py32f415","packageVersion":"<绑定版本>","device":"<完整料号>","package":"<封装>","action":"pin","pad":"PB2"}}
```

以下 Node.js 命令用于独立开发调试。`$SkillRoot` 是构建后 `SKILL.md` 所在目录。脚本从 `--request` 参数或标准输入读取一个 JSON 请求，并通过标准输出返回 JSON。打包脚本默认加载同目录下的 `references/knowledge/`。

```powershell
$manifest = Get-Content -Raw (Join-Path $SkillRoot 'manifest.json') | ConvertFrom-Json
$request = @{
    packageId = $manifest.package_id
    packageVersion = $manifest.version
    device = 'PY32F415C1BTH'
    package = 'LQFP48'
    action = 'instances'
} | ConvertTo-Json -Compress
node (Join-Path $SkillRoot 'query.cjs') --request $request
```

## 操作

| 操作 | 输入 | 结果 |
| --- | --- | --- |
| `info`、`instances` | 工程目标 | 料号信息或覆盖的外设实例 |
| `coverage` | 工程目标 | `data.items` 返回外设、料号及覆盖缺口；基础包 `items` 为空，缺口在 `gaps` |
| `peripheral_config` | `instance` | 当前基础包未提供外设参数专项，返回 `not_covered` |
| `peripheral_fields` | `instance`、`field` | 当前基础包未提供 HAL 字段专项，返回 `not_covered` |
| `resolve` | `instance`，可选 `selections`、`selectedPins`、`occupiedPins`、`occupiedChannels`、`clock` | 生效参数、候选资源和工程输入核对结果；`clock.values` 给出工程时钟配置 |
| `calculate` | `instance`、`calculation`、`inputs` | 当前基础包未提供外设计算，返回 `not_covered` |
| `verify` | `instance` 或 `instances`，可选 `selections`/`selectionsByInstance`、`selectedPins`/`selectedPinsByInstance`、`occupiedPins`/`occupiedPinsByInstance`、`direction`/`channel`/`occupiedChannels`/`dmaByInstance`、`clock`、`build` | 只读核对参数、引脚、NVIC、DMA、RCC、覆盖和构建记录；不写工程；跨实例重复引脚或 DMA 通道返回 `conflict` |
| `parameters` | `instance`，可选 `selections` | 生效参数定义或字段适用状态 |
| `pins` | `instance`，可选 `signals` 或 `selections`，可选 `selectedPins` 和 `occupiedPins` | 给定信号的封装候选，以及实选引脚和占用核对结果。省略 `signals` 且无 `selections` 时返回该实例全部信号；请求信号中无候选的列入 `emptySignals`，只有全部请求信号都无候选才返回 `not_covered` |
| `pin` | `pad` | 单个封装的引脚号和全部复用功能（`signal`/`af`/`value`），用于“某引脚还能做什么” |
| `nvic` | `instance` 或 DMA `channel` | IRQ 编号、向量名和共享实例或通道 |
| `dma` | `instance`、`direction`（`RX` 或 `TX`），可选 `channel` 和 `occupiedChannels` | 方向对应的请求、通道候选或所选通道核对结果 |
| `rcc` | `instance`，可选 `includeFrequency`、`clock` | 查询门控、路径和工作频率。只查门控和结构路径时，传 `includeFrequency: false` 并省略 `clock` |
| `guide` | `instance` | 返回外设或中间件的专项指南，路径相对于 `references/knowledge/`。未声明或文件缺失时返回 `not_covered` |

`ips/<IP>/parameters.json` 按参数模块组织：`MODE`、`Parameter`（含 `groups`）、`GPIO`、`NVIC`、`DMA`。查询会把模块和分组展平成 `data.parameters`，字段名以查询结果为准；`GPIO`/`NVIC`/`DMA` 是资源模块占位，实际候选仍由 `pins`、`nvic`、`dma` 动作返回。已导出的外设见 `coverage` 的 `data.items`；`peripheral_config`、`peripheral_fields` 和 `calculate` 尚未声明，会返回 `not_covered`。

## 时钟频率

- `clock.values` 的键是时钟节点 ID。倍频和分频优先用实际倍率或除数，例如 `PLL_MUL: 2`、`APB1_DIV: 1`。仍可传厂商选项 ID。多个档位共用倍率时须指定选项 ID。时钟源选择用选项 ID，源频率用 Hz。合法值以包内 `references/knowledge/clock.json` 为准，可用 `read_skill` 读取。
- `rcc` 在提供 `clock.values` 时返回 `frequencySource: "clock.values"`；缺输入返回 `missing_input`，`missing` 列出缺少的节点（如 `AHB_DIV`、`APB1_DIV`）。
- `clock.measured` 提供本次查询的外部频率证据（如实测 PCLK），回执用 `frequencySource: "request"` 标记。与工程推导值不一致时返回 `frequencyMismatch: { derivedHz, requestHz }`。TIM 需要可确定的 APB 分频，ADC 需要可确定的 ADC 分频。
- 无效的节点 ID、选项或越界频率返回 `invalid_value`。
- `resolve` 的时钟缺口留在 `resources.rcc`，不影响其他资源；不能因 `resources.rcc` 是 `missing_input` 就丢弃引脚、NVIC 或 DMA 结果。

例如 HSI 24 MHz 经 PLL ×2、AHB 和 APB1 不分频。把这段作为 `rcc` 请求的 `clock.values`，TIM2 返回 48 MHz。

```json
{"HSI_SRC":24000000,"PLL_SRC_SEL":"HSI","PLL_MUL":2,"SYSCLK_SEL":"PLL","AHB_DIV":1,"APB1_DIV":1}
```

如果回执指出枚举或倍率无效，按字段查看 `allowedValues` 和 `optionIds`。有结构化时钟结果时，检查 `rcc` 或 `resolve.data.resources.rcc` 的实际状态和频率。

## `resolve` 的一次完整请求

```powershell
$request = @{
    packageId = $manifest.package_id
    packageVersion = $manifest.version
    device = 'PY32F415C1BTH'
    package = 'LQFP48'
    action = 'resolve'
    instance = 'UART1'
    selections = @{}
    selectedPins = @{ TX = @{ pad = 'PB13'; af = 12 } }
    occupiedPins = @()
    clock = @{
        values = @{
            HSI_SRC = 24000000
            HSI_DIV = 'div1'
            SYSCLK_SEL = 'HSISYS'
            AHB_DIV = 'div1'
            APB1_DIV = 'div1'
        }
    }
} | ConvertTo-Json -Depth 6 -Compress
node (Join-Path $SkillRoot 'query.cjs') --request $request
```

回执中的 `data.evaluation.pins` 是引脚选择核对结果；`data.resources.nvic/dma/rcc/guide` 是资源查询结果。外层 `status=ok` 只表示查询完成，不代表工程可接入，必须看内层 `status`、`selectionStatus` 和 `missing`。

## `verify`

```json
{
  "packageId": "puya.py32f415",
  "packageVersion": "<绑定版本>",
  "device": "PY32F415C1BTH",
  "package": "LQFP48",
  "action": "verify",
  "instances": ["UART1"],
  "selectedPins": { "TX": { "pad": "PB13", "af": 12 }, "RX": { "pad": "PB11", "af": 14 } },
  "occupiedPins": [],
  "clock": { "values": { "HSI_SRC": 24000000, "HSI_DIV": "div1", "SYSCLK_SEL": "HSISYS", "AHB_DIV": "div1", "APB1_DIV": "div1" } },
  "build": {
    "command": "UV4 -b demo.uvprojx", "exitCode": 0, "artifact": "build/demo.axf",
    "artifactSha256": "sha256:<64 hex>", "sourceManifestSha256": "sha256:<64 hex>"
  }
}
```

- `instances` 是数组；也接受单个 `instance`。`selectionsByInstance`、`selectedPinsByInstance`、`occupiedPinsByInstance` 和 `dmaByInstance` 可按实例覆盖同名公共字段。
- `clock.values` 由工程时钟配置提供；缺输入返回 `missing_input`，列在 `data.missing`。`data.resources.rcc` 按实例名返回 `frequencySource`、`frequencyMismatch`、`clockPath` 和 `activePath`。
- `build` 必须包含 `command`、`exitCode`、`artifact`、`artifactSha256` 和 `sourceManifestSha256`；缺任一项返回 `incomplete`，`exitCode` 非 0 返回 `failed`。两个摘要都必须是 `sha256:<64 hex>`，来自实际构建回执。
- 引脚或 DMA 通道冲突返回 `conflict`；跨实例重复引脚、重复 DMA 通道分别由 `pins.cross-instance` 和 `dma.cross-instance` 检查报告。
- 响应 `data.checks[]` 每项包含 `id`、`status`，按实例的检查另带 `instance`；`data.missing` 和 `data.gaps` 汇总。该动作只读，不替代实际构建。

## 证据定位

- `rcc` 的 `evidence_refs` 按 `gate`（门控）、`divider`（ADC 分频）、`multiplier`（TIM 倍频）分组。对应的 `evidence_status` 对每个适用字段标记 `mapped` 或 `missing`。
- `pins` 的候选对象只返回 `pad`、`number`、`af`、`value`；只有实际被资料支撑的 pad/AF 才额外带 `evidence_refs` 和 `evidence_status: mapped`。
- 包内 `evidence-map.json` 的每条定位带可选 `match` 文本，构建校验会核对定位内容确实包含被支撑的符号；缺失、越界或不匹配都拒绝发布。

## 状态

| 状态 | 含义 |
| --- | --- |
| `ok` | 当前查询已返回。工程核对需检查内层状态和选值状态 |
| `missing_input` | `missing` 列出尚缺的输入 |
| `not_covered` | 此发布未覆盖目标、实例、资源或方向；`pins` 仅在请求的全部信号都没有候选时使用 |
| `invalid_value`、`invalid_input` | 所选值或请求格式无效 |
| `conflict` | 所选引脚或通道与已提供的占用冲突 |
| `binding_mismatch` | 包身份、版本或封装不匹配 |
| `unsupported_format` | 厂商脚本无法识别包格式 |

按 `missing` 补充会影响方案的输入。`not_covered` 时继续核对实际 SDK 或手册。对无效值使用协议字段和真实可用值。遇到 `conflict` 时先说明占用并等待选择。遇到 `binding_mismatch` 时先复核当前工程绑定，再发新请求。
