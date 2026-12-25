# 模板交接契约规范

格式：`puya-mcu-template-handoff/1`

## 1. 目标与边界

- 事实源：`knowledge/mcu/puya/<series>/data/**`、`module.json`、`sources.json`，以及 `--sources-root` 指定的原厂资料根（仅用于摘要复核）。
- 产物：`build/template-handoff/<series>/`，供 `chip-template-generate-v2` 适配层读取。
- 不读取 V3 模板源码、不依赖 `V3_ROOT`、不读取 `chip-knowledge-research`。
- 不修改 `data/`；所有转换必须确定性（UTF-8、LF、固定键顺序、无时间戳）。
- 结构化错误与冲突一律失败退出，不写半成品；`--allow-incomplete` 只能导出 `complete: false` 的 preview 产物，允许项见 §6。

## 2. 输出版本与命令

```powershell
pnpm template:export --series mcu/puya/py32f072e --sources-root <原厂资料根> --out build/template-handoff [--allow-incomplete]
pnpm template:verify --series mcu/puya/py32f072e --sources-root <原厂资料根> --root build/template-handoff [--allow-incomplete]
```

- `--series`、`--sources-root`（或 `RAW_ROOT`）必需；不带额外 `--`。
- `--sources-root` 用于复核 `sources.json` 登记的所有文件 SHA-256 与 SDK `sha256-tree`；复算失败即失败退出。
- 导出先写临时目录，全部校验通过后原子替换 `<out>/<SERIES>/`；`--root` 指向同一根目录（含 `<SERIES>/` 子目录）。
- `template:verify` 校验 schema、清单逐文件摘要/字节数、结构不变量与来源摘要复算；`--allow-incomplete` 语义见 §6。

## 3. 目录结构

```text
build/template-handoff/<SERIES>/
  handoff-manifest.json
  series.json
  clock.json
  evidence.json
  chips/<chip>/
    info.json
    pins.json
    peripherals.json
    nvic.json
    dma.json
    readiness.json
  ips/<IP>/parameters.json
  sdk/<version>/
    manifest.json
    template-contract/<IP>.json
    cmsis/irqs.json
    indexes/sdk-index.json
  schemas/*.schema.json
```

Schema 源文件位于本仓 `tools/template/schemas/*.schema.json`，导出时复制到产物 `schemas/` 并计入清单。

## 4. 文件语义

### 4.1 `handoff-manifest.json`

字段见 `tools/template/schemas/handoff-manifest.schema.json`：

- `format`: `puya-mcu-template-handoff/1`；`schemaVersion`: `1`
- `series`、`vendor`、`subject`、`distribution`
- `sdk`: `{ version, sourceId, treeSha256, verification: "recomputed" }`
- `parts`: 来自 `module.json.parts`
- `files`: 相对路径 → `{ sha256, bytes }`。**不包含 `handoff-manifest.json` 自身**；包含 `schemas/`、`ips/` 与所有其他输出文件
- `complete`: 结构性完整性，不等于功能覆盖完整
- `coverageSummary`: 按 IP 汇总 `covered/partial/notCovered`
- `warnings`: 非阻断派生/缺口说明
- 禁止写入任何时间戳

### 4.2 `series.json`

- 身份：`series`、`vendor`、`subject`、`distribution`
- `parts`: `{ id, package, pinCount }[]`
- `sdk`: `{ version, sourceId, treeSha256, libraries, toolchains }`
  - `libraries`: 来自 `data/project/profiles/<series>.json` 支持库（如 `HAL`、`LL`）
  - `toolchains`: profile 中启动/链接/工具链涉及的目标（如 `MDK-ARM`、`IAR`、`EIDE`、`Makefile`、`CMake`）
- `sources`: `sources.json` 中已复核条目 `{ id, kind, version, digest }`，`digest` 为 `sha256:` 或 `sha256-tree:`
- `excluded`: 固定列出 v1 排除项（`middleware/**`、`calculations.json`、legacy `project/profile.json`、`ips/**/README.md`、`ips/**/peripheral-*.json`）
- `aliases`: 来自 `data/v3-aliases.json` 的版本化静态策展映射 `{ signals, ipAliases }`（无该文件时两项为空对象）；`ipAliases` 供 V3 读取 IP 名称别名，不在 V3 硬编码

### 4.3 `chips/<chip>/info.json`

| 字段 | 来源 |
| --- | --- |
| `series`、`vendor`、`package`、`core`、`supportedLibraries`、`device` | `data/devices/<chip>/info.json` / profile |
| `chip` | 芯片目录名 / `info.json.device` |
| `packagePinCount` | `module.json.parts[].pinCount` |
| `flashKb`、`ramKb`、`ioCount`、`maxFrequencyMhz` | `info.json` 的 `flash/ram/io/maxFrequency`（保留字符串） |
| `memory` | profile part `memory.flashBytes/ramBytes`（整数） |
| `startupFiles` | profile part `startup` 按工具链的 `{ source, target }` |
| `linker` | profile part `linker` 原结构 |
| `sdkVersion` | profile `sdk.version` |
| `raw` | 原始 `info.json` 对象 |

缺少 info 必需字段、profile 对应 part 缺失、内存/启动/链接路径为空或非法时失败。

### 4.4 `chips/<chip>/pins.json`

包：

```json
{
  "name": "LQFP64",
  "packtype": "LQFP",
  "pintype": "QFP",
  "pinsize": "64",
  "pinCount": 64,
  "geometry": "quad"
}
```

- 封装名由 `^([A-Z]+)(\d+)$` 解析；`packtype` 为字母族，`pinsize` 固定为十进制字符串，`pinCount` 为数值；`pintype` 来自 `tools/template/package-rules.json`（按 V3 现有口径，`LQFP`、`QFN` 均为 `"QFP"`）。未登记的封装族失败，不默认套用规则表之外的值。
- `pinsize` 与 V3 `pins.cjs` 一致为字符串。
- 方向固定四向：`left`、`down`、`right`、`up`；`direction = floor((number - 1) / (pinCount / 4))` 对应 `quad-quarter-start-left-v1`。要求 `pinCount % 4 === 0`；未登记封装族或不满足四向规则必须失败，不能默认套用。
- `geometry` v1 固定为 `"quad"`（规则表 `families[].quad === true`）。

引脚：

- `number`、`pad` 必填；GPIO 脚还要求 `port`、`gpioPin`（来自 `pin`）；电源/地脚没有这两个字段时不伪造。
- `fixedFunctions`: `functions[]` 中无 `af` 的条目。
- `alternateFunctions`: `functions[]` 中带整数 `af` 的条目，输出 `{ signal, af, macro, description?, shareGroup? }`；`macro` 取原 `value`。
- `additionalFunctions`: 其余条目。
- `raw`: 保留原始完整 `functions[]`（含 `signal/value/af/shareGroup/description` 等全部字段）。
- 别名：只允许读取 `knowledge/mcu/puya/<series>/data/v3-aliases.json`（若存在）中的静态版本化映射；格式 `{ "signals": { "原信号": "规范信号" } }`；未匹配的历史别名不静默猜测，写入 `warnings` 或失败。
- 校验：同封装 `number` 唯一；GPIO 脚 `pad` 唯一（`Vss`/`Vcc` 等电源地脚允许重名）；同一 GPIO `pad` 的 `(signal, af)` 不重复（同一信号可出现在不同 AF，例如 EVENTOUT）；`af ∈ [0,15]`；`number` 从 1 到 `pinCount` 连续。

### 4.5 `chips/<chip>/peripherals.json` 与 `ips/<IP>/parameters.json`

- `instances`: 来自 `devices/<chip>/ips.json` 的完整实例映射；至少保留 `ipType`、`profile`、`rcc`、`parameterOverrides`、`removedParameters` 及其他原始字段。
- `ipTypes`: 按 `ipType` 汇总实例名、覆盖状态、gaps。
- `parameters`: `{ "<IP>": "ips/<IP>/parameters.json" }`；导出时把所有出现在覆盖列表中的 `data/ips/<IP>/parameters.json` 复制到产物 `ips/<IP>/parameters.json`，自包含且进入 manifest 文件清单。
- `coverage`: 归一化 `coverage.json` 的覆盖条目。
- `gaps`: `coverage.json` 的 gaps 汇总（仅告警）。
- v1 排除：`middleware/**`、`calculations.json`、legacy `project/profile.json`、`ips/**/README.md`、`ips/**/peripheral-*.json`。

### 4.6 `nvic.json` 与 `dma.json`

`nvic.json`：

- `vectors`: 继承原 `nvic.vectors`，按中断编号排序；`instances` 中每个名字必须属于 `ips.json.instances` 或匹配系统资源白名单：
  - `^(FLASH|RCC|GPIO|DMA|PWR|EXTI)$`
  - `^DMA\d*_Channel\d+$`（如 `DMA1_Channel1`、F415 的 `DMA_Channel1`）
  - `^DMA\d+$`
- `irq_nvic`: 排序数组 `{ irq, number, comment, targets }`；`irq` 为向量名（如 `PVD_IRQn`），`comment` 为 `label`，`targets` 为 `instances`。
- 校验：中断名唯一、编号唯一；状态必须为 `complete` 语义（无未解析冲突）；无法解析的实例名失败。

`dma.json`：

- `channels`: 来自原 `dma.channels[]`，按 `name` 排序。
- `requests`: 按实例分组，条目保留 `request/direction/transfer/hal/ll/handleField/channels`（原始数据没有 `ll` 时输出 `null`）；`channels` 中每个名字必须在 `channels[]` 中存在；实例与请求名唯一。

### 4.7 `clock.json` 与 `evidence.json`

`clock.json`：

- 归一化 `data/clock.json`，保留 `format/series/vendor/source/nodes/consumerPaths/formulas/gaps`。
- 校验：`nodes[].id` 唯一；节点引用（`inid`、`source`、`options[].source`）与 `consumerPaths` 内节点 id 可解析；禁止包含 V3 UI 配置。

`evidence.json`：

- `sources`: 已复核来源 `{ id, kind, version, digest, verification: "recomputed" }`。
- `facts`: 原样复制 `data/evidence-map.json` 的 `facts`（不伪造未覆盖的键）。
- `derived`: 派生字段 `{ field, ruleId, inputs }[]`，至少记录引脚方向/包字段推导等。
- `canonicalData`: 没有 `evidence-map` 条目的规范数据 `{ field, origin: "canonical-data", source: "data/..." }[]`。
- 只有 `evidence-map.facts` 中实际存在的键可以声称原厂证据；其余为规范化数据来源，不宣称页码级证据。

### 4.8 `sdk/<version>/manifest.json`

- 原生字段：`series`、`version`、`sourceId`、`treeSha256`、`verification: "recomputed"`、`profile`（`drivers/driverInclude/deviceInclude/cmsisInclude/system` 相对路径）、`devicePacks`（来自 profile 的包信息；无则 `[]`）、`semantic`。
- 来源版本与 treeSha256 来自已复核的 `sources.json` SDK 条目；`--sources-root` 下的 `ctx.sdkSource.path` 是唯一 SDK 来源。
- `semantic` 记录阶段 4B 的 SDK 语义事实（附加子版本独立记录，不改变 v1 硬件字段含义）：
  - `schemaVersion: 1`、`contractSchemaVersion: "1.1"`、`parser: { name: "puya-sdk-facts", version: "1.0.0" }`
  - `contracts`: `<IP>` → `{ path: "template-contract/<IP>.json", sha256, bytes }`，按 IP 排序
  - `cmsis.irqs`: `{ path: "cmsis/irqs.json", sha256, bytes }`
  - `indexes.sdkIndex`: `{ path: "indexes/sdk-index.json", sha256, bytes }`
- `template-contract/<IP>.json`：`contract_version/schema_version "1.1"`、`identity`、`delivery`、`facts.api/macros/validators/types/examples`、`fact_resolution.initialization/capabilities`、`capabilities`、`template_projection.configuration_fields/signals/dependencies`、`evidence`、`integrity`。
  - 解析来源：`sdkSource.path` 下 `Drivers/**/{Inc,Src}` 的驱动头/源文件、`Projects/*/Example[_LL]/` 官方例程、`Drivers/**/Device/**/Include/*.h` CMSIS 设备头；不读取其他仓库或缓存。
  - 每条证据带 `source_id`、`source_sha256`（SDK tree digest）、`authority: "sdk"`、`status: "observed"`、相对 `path` 与源码行号。
  - `delivery` 按系列 `distribution` 生成：`distributable` → `knowledge_contract/published/review_required=false`；`local_only` → `local_sdk_fallback/ephemeral/review_required=true`，V3 适配层不得把 `local_only` 当已发布自动放行。
- `cmsis/irqs.json`：`{ schema_version: 1, series, irqs: [{ name, value, comment, sources: [{ file, path, start_line, end_line }] }] }`，合并设备头变体并按 `value/name` 排序。
- `indexes/sdk-index.json`：`schemaVersion`、`series`、`sdkVersion`、`treeSha256`、`summary`、`headers`、`macros`、`enumMembers`、`inlineFunctions`、`irqs`（无时间戳、无绝对路径）。
- V3 旧加载器需要的 `sdk.series`、`schema_version`、`completeness.complete`、`delivery.publish_state`、`parser.version` 及 `resolved-inputs.json.resolved_versions.sdk_root` **不写入 puya 原生文件**，由 V3 适配层合成（见计划 `2026-12-25-template-handoff-plan.md` §4.8）。
- 导出默认失败关闭：缺 SDK 源目录/驱动文件、解析异常、证据引用不完整时直接失败，不留下半成品。

### 4.9 `chips/<chip>/readiness.json`

- 字段：`series`、`chip`、`distribution`、`status`（`ready` / `preview`）、`automation`（`auto_allowed` / `review_required`）、`structural.checks[]`、`missingFacts`、`conflicts`、`warnings`。
- `structural.checks` 名称固定集合：`schema`、`sources`、`info`、`pins`、`af`、`clock`、`peripherals`、`nvic`、`dma`、`sdk`、`evidence`。
- `status = ready`：全部结构检查通过；`automation = auto_allowed` 仅当 `status=ready` 且 `distribution=distributable`，其余 `review_required`。
- coverage `partial`/gaps 只进 `warnings` 与 `coverageSummary`，不导致 `complete=false` 或 `fail`。
- 冲突/schema/摘要/引用错误始终失败退出且不写文件；不产生 `blocked` 交接文件。

## 5. 字段映射表（puya data → handoff）

| 来源 | 目标 | 规则 |
| --- | --- | --- |
| `module.json.parts` | `series.json.parts`、`manifest.parts`、`info.packagePinCount` | 保留 `id/package/pinCount` |
| `sources.json` | `series.json.sources`、`evidence.json.sources`、`manifest.sdk`、`sdk/manifest.json` | 使用复核后的 sha256/tree digest |
| `devices/<chip>/info.json` | `info.json` 主字段 + `raw` | `flash/ram/io/maxFrequency` 保持字符串；`package` 与 `packagePinCount` 交叉校验 |
| `project/profiles/<series>.json` | `info.memory/startupFiles/linker/sdkVersion`、`sdk/manifest.profile`、`series.sdk` | profile part 必须覆盖全部 `module.parts` |
| `devices/<chip>/pins.json` | `pins.json` | `pin→gpioPin`、`value→macro`（AF 项）、`af` 保持整数；`raw` 保留原函数对象 |
| `devices/<chip>/ips.json` | `peripherals.json.instances` | 保留全部实例字段（含 `parameterOverrides`/`removedParameters`） |
| `coverage.json` | `peripherals.json.coverage/gaps/ipTypes`、`manifest.coverageSummary` | 仅告警，不改 `complete` |
| `devices/<chip>/nvic.json` | `nvic.json.vectors/irq_nvic` | 白名单校验、按编号排序 |
| `devices/<chip>/dma.json` | `dma.json` | channels 排序、请求按实例分组并校验引用 |
| `data/clock.json` | `clock.json` | 保留节点/消费者/公式/gaps；校验引用 |
| `data/evidence-map.json` | `evidence.json.facts` | 只复制已有键并记录 rules derived/canonicalData |
| `data/ips/<IP>/parameters.json` | `ips/<IP>/parameters.json` | 自包含复制，进入 manifest |

## 6. `complete`、`status`、`--allow-incomplete` 语义

- `complete` 仅表示结构事实完整（必需文件齐全且结构校验通过）。
- coverage 全部 `partial` 是正常状态，不是结构失败；仅进入 `warnings`/`coverageSummary`。
- 默认导出（不带 `--allow-incomplete`）：任何结构缺失/失败 → 非零退出、不保留输出。
- 冲突、schema 错误、摘要不符、引用断裂：**无论是否带 `--allow-incomplete` 都失败退出且不写任何文件**（不写 `blocked` 文件）。
- `--allow-incomplete` 仅允许 spec 中枚举的非冲突缺失项（阶段 2 实现时写入规则表）：
  - 产物 `manifest.complete = false`
  - `readiness.status = "preview"`
  - `readiness.automation = "review_required"`
  - `missingFacts` 列出缺口
- `template:verify --allow-incomplete` 才能接受 `complete=false` 产物，且仍必须通过 schema、清单摘要与来源复算。

## 7. 版本与扩展

- schema 变更需提升 `schemaVersion` 并同步 `schemas/` 与测试；旧版本产物不得被新 `template:verify` 误判为通过。
- SDK template-contract（阶段 4B）作为 `sdk/<version>/` 子结构扩展，由 `semantic.contractSchemaVersion`（当前 `1.1`）记录；不改变 v1 硬件字段含义。
- 别名/封装规则变更必须在 puya 仓内版本化并附依据；不读取 V3 源码推导。
