# 普冉知识包查询

在 MCU Studio 中调用 `knowledge_query({ skill, request })`。`skill` 使用会话快照暴露的 Skill 名，`request` 每次必填 `packageId`、`packageVersion`、`device` 和 `package`。下面假定已知引脚为 PB2，调用前把三个占位值替换成本轮实际绑定的版本、料号和封装。

```json
{"skill":"kb-mcu-puya-py32f072e","request":{"packageId":"puya.py32f072e","packageVersion":"<绑定版本>","device":"<完整料号>","package":"<封装>","action":"pin","pad":"PB2"}}
```

以下 Node.js 命令用于独立开发调试。`$SkillRoot` 是构建后 `SKILL.md` 所在目录。脚本从 `--request` 参数或标准输入读取一个 JSON 请求，并通过标准输出返回 JSON。打包脚本默认加载同目录下的 `references/knowledge/`。

```powershell
$manifest = Get-Content -Raw (Join-Path $SkillRoot 'manifest.json') | ConvertFrom-Json
$request = @{
    packageId = $manifest.package_id
    packageVersion = $manifest.version
    device = 'PY32F072C1BT7-E'
    package = 'LQFP48'
    action = 'instances'
} | ConvertTo-Json -Compress
node (Join-Path $SkillRoot 'query.cjs') --request $request
```

## 操作

| 操作 | 输入 | 结果 |
| --- | --- | --- |
| `info`、`instances` | 工程目标 | 料号信息或覆盖的外设实例 |
| `coverage` | 工程目标 | `data.items` 返回外设、料号及覆盖缺口，`data.middleware` 返回中间件 SDK 资料 |
| `peripheral_config` | `instance` | ADC1 或 TIM14 的当前目标配置摘要、逻辑信号、参数、约束和覆盖范围 |
| `peripheral_fields` | `instance`、`field`（SDK 字段名或完整路径） | 一个已覆盖 HAL 字段的合法值或范围及来源 |
| `resolve` | `instance`，可选 `selections`、`selectedPins`、`occupiedPins`、`occupiedChannels`、`clock` | 生效参数、候选资源和工程输入核对结果；`clock.values` 给出工程时钟配置 |
| `calculate` | `instance`、`calculation`、`inputs` | 外设数值配置、可实现值和误差 |
| `verify` | `instance` 或 `instances`，可选 `selections`/`selectionsByInstance`、`selectedPins`/`selectedPinsByInstance`、`occupiedPins`/`occupiedPinsByInstance`、`direction`/`channel`/`occupiedChannels`/`dmaByInstance`、`clock`、`build` | 只读核对参数、引脚、NVIC、DMA、RCC、覆盖和构建记录；不写工程；跨实例重复引脚或 DMA 通道返回 `conflict`；`resources.rcc` 按实例返回 |
| `parameters` | `instance`，可选 `selections` | 生效参数定义或字段适用状态。支持硬件实例以及 `USB_DEVICE`、`FreeRTOS` |
| `pins` | `instance`，可选 `signals` 或 `selections`，可选 `selectedPins` 和 `occupiedPins` | 给定信号的封装候选，以及实选引脚和占用核对结果。省略 `signals` 且无 `selections` 时返回该实例全部信号；请求信号中无候选的列入 `emptySignals`，只有全部请求信号都无候选才返回 `not_covered` |
| `pin` | `pad` | 单个封装的引脚号和全部复用功能（`signal`/`af`/`value`），用于“某引脚还能做什么” |
| `nvic` | `instance` 或 DMA `channel` | IRQ 编号、向量名和共享实例或通道 |
| `dma` | `instance`、`direction`（`RX` 或 `TX`），可选 `channel` 和 `occupiedChannels` | 方向对应的请求、通道候选或所选通道核对结果 |
| `rcc` | `instance`，可选 `includeFrequency`、`clock` | 查询门控、路径和工作频率。只查门控和结构路径时，传 `includeFrequency: false` 并省略 `clock` |
| `guide` | `instance` | 返回外设或中间件的专项指南，路径相对于 `references/knowledge/`。未声明或文件缺失时返回 `not_covered`。外设的 `resolve.data.resources.guide` 同值 |

`ips/<IP>/parameters.json` 按参数模块组织：`MODE`、`Parameter`（含 `groups`）、`GPIO`、`NVIC`、`DMA`。查询会把模块和分组展平成 `data.parameters`，字段名以查询结果为准；`GPIO`/`NVIC`/`DMA` 是资源模块占位，实际候选仍由 `pins`、`nvic`、`dma` 动作返回。

在 MCU Studio 中读取 `guide` 返回的资料时，将相对路径拼到 `references/knowledge/` 后，再把完整的 Skill 内路径作为 `read_skill.path`。例如 `ips/TIM/README.md` 对应 `references/knowledge/ips/TIM/README.md`。Markdown 链接用于导航，Host 根据发布包文件清单校验读取范围与内容。

### 中间件

`coverage` 的 `data.middleware` 按组件提供 SDK 源和例程。`guide` 操作返回 `middleware/<组件>/README.md`，读取时拼接 `references/knowledge/`。`coverage.data.middleware[<组件>].guide` 则是可以直接传给 `read_skill.path` 的完整包内路径。

按正常绑定参数调用 `parameters`，`instance` 传 `USB_DEVICE` 或 `FreeRTOS`。省略 `selections` 时查看完整参数；传入 `selections` 时核对字段适用性。例如 `{"Activated":true,"DeviceClass":"MSC","Storage":"SPI_FLASH"}` 会让存储选项生效。`referenceValue` 是 SDK 样例值，工程实选值由调用方提供。

USB 引脚、时钟、中断及硬件资源查询使用 `instance: "USB"`。FreeRTOS 的移植层、时基及任务设置按当前工程和 SDK 例程核对。

## 外设配置试验

`peripheral_config` 可按需读取 ADC1 外部单通道软件触发和 TIM14 单通道边沿对齐 PWM 的配置结论。常规分析也可以直接使用 `parameters` 和工程 SDK。请求沿用 `packageId`、`packageVersion`、`device` 和 `package`。`data.modes[].signals` 已按当前封装过滤。用 `pins` 确认具体 pad/AF，用 `rcc` 确认工作时钟。摘要里的值服务于 `data.coverage` 所列用法。遇到其它模式时继续用 `guide`、`parameters` 和资料工具核对。

`peripheral_fields` 用 `field` 精确查询一个 HAL 字段，例如 `ADC_InitTypeDef.ExternalTrigConv`。试验包提供 ADC1 的 `ExternalTrigConv` 和 TIM14 的 `Prescaler`、`Period`、`OCMode`。`data.modes` 有值时，工程范围应用于对应工作方式。TIM14 PWM 的 `Period` 和摘要共用 1–65535，ARR=0 停止计数。若原始 SDK 字段注释给出更宽范围，仍使用当前模式的工程范围。ADC1 的触发枚举是 HAL 规则组字段列表，试验配置覆盖软件触发。`evidence_refs` 可在会话回执中打开 SDK 或手册定位。`not_covered` 表示试验包缺该实例或字段来源，继续回查现有资料。

## `resolve` 的一次完整请求

命令沿用上文从成品目录读取的 `$manifest`。

```powershell
$request = @{
    packageId = $manifest.package_id
    packageVersion = $manifest.version
    device = 'PY32F072R1BT7-E'
    package = 'LQFP64'
    action = 'resolve'
    instance = 'USART1'
    selections = @{
        Mode = 'Asynchronous'
        DataDirection = 'RX'
        HardwareFlowControl = 'disable'
    }
    selectedPins = @{ RX = @{ pad = 'PA10'; af = 1 } }
    occupiedPins = @()
    clock = @{
        values = @{
            HSI_SRC = 24000000
            SYSCLK_SEL = 'HSISYS'
            AHB_DIV = 'div4'
            APB_DIV = 'div1'
        }
    }
} | ConvertTo-Json -Depth 6 -Compress
node (Join-Path $SkillRoot 'query.cjs') --request $request
```

ADC 当前交付规则组单通道切片，通道用 `IN0`–`IN15` 的布尔字段选择，同一实例只能选一个。例如 LQFP48 的 `IN4` 查询：

```json
{
  "packageId": "puya.py32f072e",
  "packageVersion": "<绑定版本>",
  "device": "PY32F072C1BT7-E",
  "package": "LQFP48",
  "action": "pins",
  "instance": "ADC1",
  "selections": { "IN4": true }
}
```

回执中的 `data.parameters` 是完整生效定义；`data.hints` 是供 Agent 结合手册和 SDK 进一步判断的提示，不是查询校验结果；`data.evaluation.parameters` 是本次选值的字段状态；`data.evaluation.pins` 是引脚选择核对结果；`data.resources.nvic/dma/rcc/guide` 是资源查询结果。外层的 `status=ok` 只表示查询完成，不代表工程可接入，必须看内层 `status`、`selectionStatus` 和 `missing`。

## 时钟频率

- `clock.values` 的键是时钟节点 ID。倍频和分频优先用实际倍率或除数，例如 `PLL_MUL: 2` 和 `APB_DIV: 1`。仍可传厂商选项 ID。多个档位共用倍率时须指定选项 ID。时钟源选择用选项 ID，源频率用 Hz。合法值以包内 `references/knowledge/clock.json` 为准，可用 `read_skill` 读取。匹配当前料号和封装的工程时钟可由 MCU Studio 在请求省略 `clock.values` 时补入。
- `rcc` 在提供 `clock.values` 时返回 `frequencySource: "clock.values"`；缺输入返回 `missing_input`，`missing` 列出缺少的节点（如 `AHB_DIV`、`APB_DIV`）。
- `clock.measured` 提供本次查询的外部频率证据（如实测 PCLK），回执用 `frequencySource: "request"` 标记。与工程推导值不一致时返回 `frequencyMismatch: { derivedHz, requestHz }`。TIM 需要可确定的 APB 分频，ADC 需要可确定的 ADC 分频。可在请求里提供 `measured.ppre` 或 `measured.adcDiv`，省略时使用工程分频。
- 无效的节点 ID、选项或越界频率返回 `invalid_value`。USB 的 `usb-sdk` 组合返回 48 MHz、`valid: null` 和 `sourceConflict: "usb-sdk"`，表示频率可计算，来源仍有冲突。
- `resolve` 的时钟缺口留在 `resources.rcc`，不影响其它资源；不能因 `resources.rcc` 是 `missing_input` 就丢弃参数、引脚、NVIC 或 DMA 结果。

例如 HSI 24 MHz 经 PLL ×2、AHB 和 APB 不分频。把这段作为 `rcc` 请求的 `clock.values`，TIM3 返回 48 MHz。

```json
{"HSI_SRC":24000000,"PLL_SRC_SEL":"HSI","PLL_MUL":2,"SYSCLK_SEL":"PLL","AHB_DIV":1,"APB_DIV":1}
```

如果回执指出枚举或倍率无效，按字段查看 `allowedValues` 和 `optionIds`。有结构化时钟结果时，检查 `rcc` 或 `resolve.data.resources.rcc` 的实际状态和频率。

## 外设计算

先通过 `coverage.data.calculations` 确认实例和模式。用 `rcc` 求有效的外设频率，将结果填入 `inputs.clockHz`。计算会回显输入，不推测缺失时钟。每次请求仍携带四个绑定字段。成功回执中的 `configuration` 是配置值，`actual` 是实现值，`error` 是实现值减去请求值。`evidence_refs` 指向适用的手册条目。

| `calculation` | `inputs.mode` | 计算输入 |
| --- | --- | --- |
| `tim.pwm` | `edge_up_pwm1` | 求配置时填 `targetHz` 和 `dutyPercent`，可固定 `psc` 或 `counterHz`。反算用 `psc`、`arr` 和 `ccr`，也可指定 `dutyPercent` 求 `ccr`。 |
| `tim.dead_time` | `complementary_pwm` | 填 `ckd` 和 `dtg` 反算死区，或填 `ckd` 和 `minDeadTimeNs` 选出满足下限的最短死区。 |
| `adc.conversion_time` | `regular_single` | 填 `resolutionBits` 和 `sampleCycles` 计算，或用 `minSampleTimeNs` 选择满足下限的最短采样档。 |

下面是 TIM3 的一组请求参数。回执得到 `PSC=47`、`ARR=999`、`CCR=500`、1 kHz、50%。本模式用 `ARR + 1` 个计数表示一周期，`CCR` 按同一规则取最近整数。固定配置需要 100% 时检查 `dutyRule.supportsFullDuty`。计算值以定时器计数和输出参考信号为依据，输出极性与引脚行为由工程配置决定。

```json
{
  "packageId": "puya.py32f072e",
  "packageVersion": "0.1.42",
  "device": "PY32F072R1BT7-E",
  "package": "LQFP64",
  "action": "calculate",
  "instance": "TIM3",
  "calculation": "tim.pwm",
  "inputs": {"mode":"edge_up_pwm1","clockHz":48000000,"targetHz":1000,"counterHz":1000000,"dutyPercent":50}
}
```

`not_covered` 表示该实例或模式缺少计算支持。`unattainable` 表示指定的固定计数频率、精确占空比端点或最小时间超出可实现范围。PWM 目标频率可近似时回执给出频率误差。ADC 转换速率为时钟周期推导的理论值，实际吞吐还取决于触发与数据读取方式。TIM1 的 `tim.dead_time` 结果描述互补输出死区。

## `verify`

```json
{
  "packageId": "puya.py32f072e",
  "packageVersion": "<绑定版本>",
  "device": "PY32F072C1BT7-E",
  "package": "LQFP48",
  "action": "verify",
  "instances": ["USART1"],
  "selections": { "Mode": "Asynchronous", "DataDirection": "RX", "HardwareFlowControl": "disable" },
  "selectedPins": { "RX": { "pad": "PA10", "af": 1 } },
  "occupiedPins": [],
  "clock": { "values": { "HSI_SRC": 24000000, "SYSCLK_SEL": "HSISYS", "AHB_DIV": "div4", "APB_DIV": "div1" } },
  "build": {
    "command": "UV4 -b demo.uvprojx", "exitCode": 0, "artifact": "build/demo.axf",
    "artifactSha256": "sha256:<64 hex>", "sourceManifestSha256": "sha256:<64 hex>"
  }
}
```

- `instances` 是数组；也接受单个 `instance`。`selectionsByInstance`、`selectedPinsByInstance`、`occupiedPinsByInstance` 和 `dmaByInstance` 可按实例覆盖同名公共字段。
- `clock.values` 由工程时钟配置提供；缺输入返回 `missing_input`，列在 `data.missing`。`data.resources.rcc` 按实例名返回 `frequencySource`、`frequencyMismatch`、`clockPath` 和 `activePath`。
- `build` 必须包含 `command`、`exitCode`、`artifact`、`artifactSha256` 和 `sourceManifestSha256`；缺任一项返回 `incomplete`，`exitCode` 非 0 返回 `failed`。两个摘要都必须是 `sha256:<64 hex>`，来自实际构建回执，不能用命令字符串或文件名代替。
- 引脚或 DMA 通道冲突返回 `conflict`；跨实例重复引脚、重复 DMA 通道分别由 `pins.cross-instance` 和 `dma.cross-instance` 检查报告。覆盖项有 `gaps` 时返回 `incomplete`，并在 `data.gaps` 原样列出。
- 响应 `data.checks[]` 每项包含 `id`、`status`，按实例的检查另带 `instance`；`data.missing` 和 `data.gaps` 汇总。该动作只读，不替代实际构建。

## 证据定位

- `rcc` 的 `evidence_refs` 按 `gate`（门控）、`divider`（ADC 分频）、`multiplier`（TIM 倍频）分组。对应的 `evidence_status` 对每个适用字段标记 `mapped` 或 `missing`。仅已映射字段带来源定位。
- `pins` 的候选对象只返回 `pad`、`number`、`af`、`value`；`resolve.resources.pins` 使用同一套候选装饰。只有实际被资料支撑的 pad/AF 才额外带 `evidence_refs` 和 `evidence_status: mapped`。未映射候选不返回 `evidence_status`，表示结构化引脚数据可用但没有逐条散文证据，不代表引脚或 AF 错误。
- `resolve` 中 `resources.rcc` 和 `evaluation.pins.candidates` 使用同一套引用；页面与会话从查询结果打开同一条 `evidenceRef`。
- 包内 `evidence-map.json` 的每条定位带可选 `match` 文本，构建校验会核对定位内容确实包含被支撑的符号；缺失、越界或不匹配都拒绝发布。

## 状态

| 状态 | 含义 |
| --- | --- |
| `ok` | 当前查询已返回。工程核对需检查内层状态和选值状态 |
| `missing_input` | `missing` 列出尚缺的输入 |
| `not_covered` | 此发布未覆盖目标、实例、资源或方向；`pins` 仅在请求的全部信号都没有候选时使用 |
| `unsupported` | 当前实例没有所选模式 |
| `invalid_value`、`invalid_input` | 所选值或请求格式无效 |
| `conflict` | 所选引脚或通道与已提供的占用冲突 |
| `binding_mismatch` | 包身份、版本或封装不匹配 |
| `unsupported_format` | 厂商脚本无法识别包格式 |

按 `missing` 补充会影响方案的输入。`not_covered` 时继续核对实际 SDK 或手册，`unsupported` 时按当前实例重新选模式。对无效值使用协议字段和真实可用值。遇到 `conflict` 时先说明占用并等待选择。遇到 `binding_mismatch` 时先复核当前工程绑定，再发新请求。

## 选值规则

- `templateInitial` 是知识包提供的参考初值。实际工程值通过 `selections` 传入。
- 枚举参数用原始 `value`，不要用显示 `label`；数值参数按 `unit` 和 `min`/`max`/`ranges` 校验。
- 条件字段未满足时返回 `not_applicable`；缺少会改变结果的条件时返回 `missing_input`，按顺序补齐。
- 实例覆盖在 `ips.json` 中先应用，再按当前封装裁剪没有 AF 的信号；两者都以查询结果为准，不要读原始 JSON 自行合并。
- `resolve` 返回的 `resources.pins` 使用 `USART1_RX` 这样的完整名字；`evaluation.pins.candidates` 使用 `RX` 这样的请求信号名。

