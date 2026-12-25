# 普冉仓结构化交接计划（面向模板添加）

日期：2026-12-25（评审后修订版）

目标：以 `chip-knowledge-puya` 现有 `data/` 为唯一事实源，生成独立、规范化、可校验的模板交接产物，供 `chip-template-generate-v2` 做芯片添加；知识包发布到 `mcustudio-harness` 继续作为另一条独立链路。

本版不沿用 `chip-knowledge-research` 的 `artifacts/facts/` 文件布局和字段命名；research 只允许用于离线人工对账，不作为命令、测试或 CI 依赖。

## 0. 评审结论与关键决策

> 实施进度：阶段 1（契约/schema/命令）与阶段 2/3 的 F072E/F415 导出校验已落地；阶段 4A/4B（V3 适配与 SDK 合同）待 V3 侧配合实施。

| 问题 | 决策 |
| --- | --- |
| 与 V3 现有消费契约不兼容 | 采用**方案 B**：puya 输出新的 `puya-mcu-template-handoff/1` 布局，V3 侧增加适配层；同时把 V3 适配层影响的工具、技能、测试完整列在 §2 和阶段 4A |
| SDK 语义合同缺失 | V3 的 `template-contract/<IP>.json` 是 SDK API/macro/example 证据，不是旧文件名问题；puya v1 硬件交接不凭空生成它。阶段 4A 期间 V3 用 `local_sdk_fallback`（`review_required=true`）过渡；阶段 4B 在 puya 增加 SDK facts/template-contract 导出，之后才移除 fallback |
| `generatedAt` 与确定性冲突 | 清单及所有交接产物不写时间戳；需要时间时只由命令 stdout 输出，不进入被校验字节 |
| `complete` / `local_only` / coverage | 分离“结构完整性”“特性覆盖度”“交付范围”：coverage 全部 `partial` 不算结构失败；F415 等未完成系列用显式 `--allow-incomplete` 导出 preview，绝不冒充 ready |
| SDK 摘要校验输入 | `template:export` 和 `template:verify` 都增加必需输入 `--sources-root`（或 `RAW_ROOT`），通过 `tools/vendor-knowledge/sources.mjs` 复算文件与 SDK 树摘要 |

## 1. 两条输出链路

| 链路 | 消费者 | 事实源 | 产物 |
| --- | --- | --- | --- |
| 知识包 | `mcustudio-harness` | `knowledge/mcu/puya/<series>/data` + `sources.json` | `build/knowledge-skills/<skill_id>/`、`build/release/<vendor>-studio-assets/` |
| 模板交接 | `chip-template-generate-v2` | 同上 | `build/template-handoff/<series>/`（新增） |

约束：

- 两条链路都只从 puya 源码和原厂资料生成，不读取其他仓库。阶段 4A 过渡期唯一例外是 SDK 临时合同可由 research CLI 生成（见 §2.1）；阶段 4B 完成后恢复完全无 research 依赖。
- 模板交接不读取 V3 模板源码、不依赖 `V3_ROOT`、不运行 `export*.cjs`；`export*.cjs` / `compare-v3.cjs` 保留为可选跨仓对照。
- 知识包链路保持不变。

## 2. V3 消费侧契约清点（阶段 1 前完成）

以下为 `chip-template-generate-v2` 当前对 facts 的消费点（修订时已实测确认）：

| V3 消费点 | 当前依赖 | 新交接的对应物 / 适配动作 |
| --- | --- | --- |
| `tools/knowledge-fact-loader.cjs` | `<facts>/<series>/<chip>/resolved-inputs.json`、`sdk/<ver>/manifest.json`、`sdk/<ver>/template-contract/<IP>.json`（`facts.api/macros/validators/types/examples`、`template_projection.dependencies` 等） | 加载器改读 `handoff-manifest.json`、`series.json`、`chips/<chip>/info.json`、`sdk/<ver>/manifest.json`；SDK template-contract 在阶段 4A 走 `local_sdk_fallback`，阶段 4B 改为读取 puya 生成的 `sdk/<ver>/template-contract/*.json` |
| `tools/add-chip-status.cjs` | `facts-manifest.json`、`creation-readiness.json`、`chip-profile.json`、`resolved-inputs.json`、`peripherals.json`；`complete=true`、`readiness=ready`、`automation=auto_allowed` | 适配层改读 `handoff-manifest.json`、`chips/<chip>/readiness.json`、`info.json`、`peripherals.json`；映射字段语义在 `template-handoff-spec.md` 固化 |
| `tools/creation-readiness-gate.cjs` | `creation-readiness.json` 的 `identity.series/chip`、`readiness`、`automation` | 适配层将 `chips/<chip>/readiness.json` 映射为同样的门禁输入；`local_only`/preview 不得通过 ready 门禁 |
| `tools/sync-chip-v3.cjs` | `discoverChips` 依赖 `chip-profile.json`、`resolved-inputs.json`、`creation-readiness.json`；`buildInfoFromFacts` 读取 `chip-profile.json`、`peripherals.json`、`fact-resolution.json`（`instances`、`irq_nvic`） | 适配层改用 `handoff-manifest.json` 的 `parts` 发现芯片，从 `info.json`/`peripherals.json`/`nvic.json` 读取等价字段；`nvic.json` 提供排序后的 `irq_nvic` 归一化视图 |
| `tools/assemble-ui.cjs` | `<facts>/<series>/<chip>/peripherals.json` | 适配层改读 `chips/<chip>/peripherals.json`；不改 V3 自己的 UI/Code Owner 逻辑 |
| `tools/add-chip-stages.json`、`.agents/skills/sync-v3-series-complete`（`SKILL.md`、`references/stages/00-intake.md`、`01-facts.md`、`02-base.md`、`extraction.md`、`info.md`、`nvic.md`、`pins.md`、`pipeline.md`） | 文档和 gate 中写死了 facts 文件名与 `knowledgeFactsRoot` | 更新为新契约字段、路径和 gate 命令；`01-facts.md` 的判断口径改为 `handoff-manifest.complete === true` 且 `readiness.status === 'ready'` |
| `local-paths.json` / `local-paths.example.json` | `knowledgeFactsRoot` 指向 research facts | 增加 `templateHandoffRoot`（或直接传 `--handoff-root`），示例默认指向 puya 输出；旧 `knowledgeFactsRoot` 不再用于芯片事实 |
| 测试与回归脚本 | `tests/v3/test_add_chip_status.cjs`、`tests/v3/validate_v3_series_ui_status.cjs`、`tests/v3/validate_py32md310_ui_contract.cjs`、`tests/v3/validate_py32md320_ui_contract.cjs`、`tests/v3/run_load_build_smoke_test_f072e_usart_rx.cjs`、`tests/rcc/lib/rcc-clock-audit.cjs` 及报告等 | 阶段 4A 更新夹具/路径并保留用例；阶段 4B 把 SDK template-contract 依赖切到 puya 合同；不得只改文档不改测试 |

### 2.1 方案选择

- **选择方案 B**：保留 puya 新契约，不把 research facts 布局和文件名复制进 puya；V3 增加适配层。
- **SDK 语义合同是独立能力**：v1 交接先提供硬件结构化事实；`template-contract/<IP>.json` 由阶段 4B 的 puya SDK facts 导出提供。阶段 4A 期间 V3 的编解码与 IP 匹配如需要合同，只能使用 `local_sdk_fallback`，结果记录 `source_mode=local_sdk_fallback` 且 `review_required=true`，不能宣称已完成 research 替换。
- **4A 的 fallback 来源**：V3 现有 `knowledge-fact-loader.cjs` 不会自动生成 `template-contract`；临时合同必须由 `chip-knowledge-research facts local-sdk-contract` CLI 在 V3 侧生成本地缓存（记录所用 research 版本与 SDK 摘要）。这是**阶段 4A 唯一的显式过渡依赖**，阶段 4B 由 puya SDK facts 导出替换后删除。若 4A 不允许出现该依赖，则 IP matching/deep-audit/RCC 合同相关验收顺延到 4B，4A 只交付硬件 facts 交接与适配。
- **V3 `pins.cjs`**：V3 当前注明 `pins.cjs` 由模板仓自行维护，不再由外部 facts 生成；本次不强行让 V3 重新从 facts 生成 `pins.cjs`，阶段 4A 验收中它保持不变，由 pins 对比/校验确认一致性。

## 3. 事实源与规范化原则

事实源：

1. `knowledge/mcu/puya/<series>/data/**`：`manifest.json`、`clock.json`、`coverage.json`、`evidence-map.json`、`devices/<chip>/{info,pins,ips,nvic,dma}.json`、`project/profiles/<SERIES>.json`。
2. `knowledge/mcu/puya/<series>/module.json`、`sources.json`。
3. 新交接 `build/template-handoff/<series>/` 只能由上述源数据 + `--sources-root` 原厂资料确定性生成。

纳入与排除（v1 固定）：

- **纳入**：`manifest.json`、`clock.json`、`coverage.json`、`evidence-map.json`、所有芯片的 `devices/<chip>/*.json`、`project/profiles/<SERIES>.json`、`ips/*/parameters.json`（复制入交接目录，见 §4.5）。
- **排除**：`middleware/**`、`calculations.json`、legacy `project/profile.json`、`ips/**/README.md`、`ips/**/peripheral-*.json`；若 V3 后续需要，必须另立契约版本，不能隐式读取 puya 源目录。

原则：

- **单一事实源**：只读取并转换，不改写 `data/`；原始字段保留在 `raw` 或引用位置。
- **显式派生**：派生字段写 `derived`/规则 ID；无规则不猜。
- **失败关闭**：结构性错误（缺必需文件、摘要不符、引用断裂、校验失败）默认失败且不写出半成品。
- **确定性**：UTF-8、LF、固定键顺序、无时间戳；重复导出逐字节一致。
- **静态策展**：别名、封装方向规则等放在 puya 仓内版本化配置文件（如 `knowledge/mcu/puya/<series>/data/v3-aliases.json`、`tools/template/package-rules.json`），由原厂资料/实测依据策展，不在运行时读取 V3 源码。

## 4. 新交接产物 `puya-mcu-template-handoff/1`

输出目录：

```text
build/template-handoff/<series>/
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
  sdk/<version>/manifest.json
  schemas/handoff.schema.json
```

### 4.1 `handoff-manifest.json`

- `format`: `puya-mcu-template-handoff/1`
- `schemaVersion`: `1`
- `series`、`vendor`、`subject`、`distribution`（`distributable` / `local_only`）
- `sdk`: 版本、source id、`treeSha256`、`verification`（`recomputed`）
- `parts`: `{ id, package, pinCount }[]`
- `files`: 相对路径 → `{ sha256, bytes }`；**不包含 `handoff-manifest.json` 自身**，避免循环依赖；`schemas/` 与 `ips/` 文件同样在清单内
- `complete`: 仅表示结构完整（全部必填文件生成且校验通过）；不表示容量/特性全部覆盖
- `coverageSummary`: 按 IP 汇总 `partial/covered/not_covered`，仅信息性与告警
- `warnings`: 派生项或覆盖缺口
- **不写 `generatedAt` 或任何时间戳**

### 4.2 `series.json`

从 `module.json`、`sources.json`、`data/manifest.json`、`data/project/profiles/<series>.json` 归一化：

- 系列身份、vendor、`distribution`、`parts`（含封装/脚数）
- SDK 版本、驱动/头文件/启动文件/链接脚本相对路径、工具链/库支持
- 来源登记列表（source id、kind、version、sha256 或 tree digest）
- 明确列出本契约排除的数据（middleware、calculations、legacy profile）

### 4.3 `chips/<chip>/info.json`

合并 `devices/<chip>/info.json` 与 profile 中同 part：

- `chip`、`series`、`vendor`、`package`、`packagePinCount`、`core`
- `flashKb`、`ramKb`、`ioCount`、`maxFrequencyMhz`
- `supportedLibraries`、`device`、`memory`（flash/ram 字节）
- `startupFiles` / `linker`（按工具链列出源与目标路径）
- `sdkVersion`
- 保留原始 `info.json` 字段到 `raw`，字段映射写入 spec

### 4.4 `chips/<chip>/pins.json`

```json
{
  "chip": "PY32F072R1BT7-E",
  "package": { "name": "LQFP64", "packtype": "LQFP", "pintype": "QFP", "pinsize": "64", "pinCount": 64, "geometry": "quad" },
  "pins": [
    {
      "number": 1,
      "pad": "PF9",
      "port": "GPIOF",
      "gpioPin": "GPIO_PIN_9",
      "direction": "left",
      "fixedFunctions": [],
      "alternateFunctions": [{ "signal": "SPI1_SCK", "af": 8, "macro": "GPIO_AF8_SPI1" }],
      "additionalFunctions": [],
      "raw": { "functions": [] }
    }
  ]
}
```

固定规则：

- 方向枚举固定为 `left`、`down`、`right`、`up`（四向，不再引入 `top/bottom`）。对 `pinCount % 4 === 0` 的四方扁平封装按 `floor((number - 1) / (pinCount / 4))` 映射为 `left/down/right/up`，1 号脚在 `left` 起始；封装规则写入 `tools/template/package-rules.json`（LQFP/QFN/TSSOP 等）；无法匹配的封装族必须显式登记或导出失败，不默认套用。
- `packtype/pintype/pinsize` 与 V3 `pins.cjs` 头部字段一致；`pinsize` 固定为十进制字符串（如 `"64"`），`pinCount` 为数值。
- `functions[]` 中含数值 `af` 的进 `alternateFunctions`（`signal`、`value`、`af`、`description`、`shareGroup` 等完整保留在 `raw` 并映射到规范字段）；固定功能进 `fixedFunctions`；其余进 `additionalFunctions`。`raw` 保留完整原始 function 对象（含 `description`、`shareGroup` 等所有字段）。
- 别名表（版本化静态配置，如 `data/v3-aliases.json`）仅显式登记跨版本命名差异，未匹配项进入 `warnings` 或失败，不静默改写。
- 同一封装内 `number`、`pad` 唯一；`af` 为 `0..15` 整数；同一 `pad` 信号不重复。

### 4.5 `chips/<chip>/peripherals.json` 与 `ips/<IP>/parameters.json`

从 `devices/<chip>/ips.json`、`data/ips/<IP>/parameters.json`、`coverage.json` 归一化：

- `instances`: 按实例输出的完整字段，包括 `ipType`、`profile`、`rcc`、`parameterOverrides`、`removedParameters` 等全部原始实例扩展，不允许只保留三字段。
- `ipTypes`: 实例汇总、覆盖状态与缺口；`capabilities` / `gaps` 来自 `coverage.json`。
- `parameters`: 交接目录自包含：将覆盖到的 `ips/<IP>/parameters.json` 复制到 `ips/<IP>/parameters.json` 并进入 `handoff-manifest.json`；`peripherals.json` 通过相对路径引用该文件，不使用仓库外路径。
- 明确不纳入：`middleware/**`、`calculations.json`、legacy `project/profile.json`、`ips/**/README.md`、`ips/**/peripheral-*.json`（v1）。

### 4.6 `nvic.json` 与 `dma.json`

- `nvic.json`: `vectors` 保留 `name`、`number`、`label`、`instances`，并输出 `irq_nvic` 归一化数组（含 `irq`、`comment`/`label`、`targets`）供 V3 适配；编号唯一、按编号排序。
- **NVIC 实例校验白名单**：`instances` 中的名字要么是 `ips.json.instances` 的实例，要么匹配显式系统资源白名单（至少 `FLASH`、`RCC`、`GPIO`、`DMA`、`PWR`、`EXTI`、`DMA\d*_Channel\d+`，如 F072E 的 `DMA1_Channel1..7`、F415 的 `DMA_Channel1..8`）；白名单在 spec 固化，未知名称失败或至少不能静默通过。
- `dma.json`: 规范化 `channels` 与按实例分组的 `requests`；保留 `request/direction/transfer/hal/ll/handleField/channels`；校验 channel 在 `channels[]` 中、实例存在、请求不重复。

### 4.7 `clock.json` 与 `evidence.json`

- `clock.json`: 从 `data/clock.json` 归一化节点、选项、消费者路径、公式、gaps；校验节点 id 唯一、`inid`/`source`/消费者引用可解析；不包含 V3 UI 配置和字段控件。
- `evidence.json`:
  - `sources`: `sources.json` 的来源条目（source id、kind、version、sha256/tree digest、文件状态）。
  - `facts`: 复制 `data/evidence-map.json` 中实际存在的引用键（如 `calculation.*`、`peripheral-field.*`、`peripheral-config.*` 及已有 `pins:`/`rcc:` 等），不伪造全量覆盖。
  - `derived`: 派生字段规则 ID + 输入 JSON pointer。
  - `canonicalData`: 没有任何证据条目但仍来自 `data/` 的事实，标记为 `origin: canonical-data` + 文件/JSON pointer，不宣称原厂页码证据。
  - 明确：原厂级证据只对 `evidence-map` 已收录的键声称；其余为规范化数据来源。

### 4.8 `sdk/<version>/manifest.json`

- SDK 版本、source id、`treeSha256`、`verification: recomputed`（由 `--sources-root` 复算实际 SDK 树）
- profile 中的 include/startup/linker/文件路径及存在性检查
- 设备包信息（如 profile 中存在）
- 阶段 4B 扩展：`indexes/`、`template-contract/<IP>.json`、`cmsis/irqs.json` 等 SDK 语义事实，作为独立 schema 子版本加入
- V3 `knowledge-fact-loader.cjs` 的 `validateManifest` 还要求 `sdk.series`、`schema_version`、`completeness.complete`、`delivery.publish_state`、`parser.version`，且入口依赖 `resolved-inputs.json.resolved_versions.sdk_root`。**这些旧字段不写入 puya 原生 manifest/文件**，由 V3 适配层合成兼容视图：
  - `sdk.series` ← `series.json.series`；`sdk.version/source_id/tree_sha256` ← 本文件与 `series.json`
  - `schema_version`/`parser.version` ← 适配层固定兼容版本
  - `completeness.complete` ← `handoff-manifest.complete && readiness.status === 'ready'`
  - `delivery.publish_state` ← 仅 `ready && distribution === 'distributable'` 时为 `published`，否则 `ephemeral`/对应 V3 状态
  - `resolved-inputs.json` 由适配层按芯片从 `series.json` 与 `info.json` 合成，至少提供 `series`、`resolved_versions.sdk_root`

### 4.9 `chips/<chip>/readiness.json`

- `status`: `ready` / `preview`（`blocked` 仅是 V3 适配层的运行态判定，不写入交接文件）
- `structural`: `checks[]` 至少覆盖 `schema`、`sources`、`info`、`pins`、`af`、`clock`、`peripherals/ips`、`nvic`、`dma`、`sdk`、`evidence`
- `missingFacts`、`conflicts`、`warnings`
- `automation`: `auto_allowed` 仅当 `status === 'ready'` 且 `distribution === 'distributable'`；否则 `review_required`
- 语义：
  - 结构性事实全部通过且交付范围允许 → `status: ready`；coverage 的 `partial`/gaps 只进 `warnings`/`coverageSummary`，不阻断结构性 ready。
  - 默认导出遇到结构性错误：失败退出，不生成/不保留半成品。
  - 冲突、schema 错误、摘要不符、引用断裂**始终失败退出且不写任何文件（包括不写 `blocked`）**，即使带 `--allow-incomplete`。
  - 显式 `--allow-incomplete` 仅允许**非冲突的未完成/缺失项**（允许项在 spec 枚举）导出 `complete: false`、`status: preview` 的产物；`template:verify` 也必须带 `--allow-incomplete` 才能接受非 complete 产物。

## 5. 命令与输入

统一使用 pnpm 脚本风格（与 README 的 `pnpm knowledge:prepare --series ...` 保持一致，不写额外的 `--`）：

```powershell
pnpm template:export --series mcu/puya/py32f072e --sources-root <原厂资料根> --out build/template-handoff
pnpm template:verify --series mcu/puya/py32f072e --sources-root <原厂资料根> --root build/template-handoff
```

- `--sources-root`（或 `RAW_ROOT`）**必需**：复用 `tools/vendor-knowledge/sources.mjs` 复算 `sources.json` 中所有文件 SHA-256 与 SDK `sha256-tree`；不一致失败。
- 不接受 `V3_ROOT`；不读取 research 路径。
- `template:verify` 校验：schema、manifest 中每个文件 SHA-256/字节数、结构不变量、来源摘要复算；`--allow-incomplete` 表示允许 preview/非 complete 产物（仍必须通过结构与摘要校验）。
- 导出先写临时目录，全部通过后原子替换目标目录；失败不留下半套产物。

## 6. 特殊处理规则清单（写入 spec 与 schema）

| 规则 | 处理 |
| --- | --- |
| 字段映射 | 在 `docs/template-handoff-spec.md` 固化：`pin → gpioPin`、function 的 `af` → `alternateFunctions[].af`、`value` → `macro`（保留原值到 raw）、`shareGroup`、`description`、`parameterOverrides`、`removedParameters` 等 |
| 引脚方向 | 四向 `left/down/right/up`，`floor((number-1)/(pinCount/4))`；封装规则表版本化；不规则封装显式登记或失败 |
| 包几何 | 从封装名/脚数推导 `packtype/pintype/pinsize`，映射表来自 V3 现有封装口径并写入 spec |
| NVIC 系统资源 | 使用显式白名单，不要求全部出现在 `ips.json.instances` |
| 覆盖度 vs 完整性 | coverage 的 `partial` 仅告警；结构性缺项才 fail closed；`complete` 不表示功能覆盖完整 |
| SDK 摘要 | 必须 `--sources-root` 复算；`verification` 写明 recomputed |
| 别名 | 静态、版本化、有原厂依据的 `v3-aliases.json`；不在运行时读 V3 源码 |
| 排除项 | middleware、calculations、legacy profile 等明确不进入 v1，避免隐式依赖 |

## 7. 实施阶段

### 阶段 1：契约与骨架

- 新增 `docs/template-handoff-spec.md`：字段映射、JSON Schema 语义、方向规则、白名单、别名规则、证据范围、排除项
- 新增 `schemas/*.json`（manifest、series、info、pins、peripherals、nvic、dma、clock、evidence、readiness、sdk manifest）
- 新增 `tools/template/export.mjs`、`tools/template/verify.mjs`、`tools/template/spec.mjs`（公共常量/规则表）
- `package.json` 增加 `template:export`、`template:verify`；README 增加命令说明
- 固定命令签名与 `--sources-root` 语义

### 阶段 2：F072E 硬件交接

- 实现 `series.json`、`info.json`、`pins.json`、`peripherals.json`、`ips/<IP>/parameters.json`、`nvic.json`、`dma.json`、`clock.json`、`evidence.json`、`sdk/<version>/manifest.json`
- 固化 `v3-aliases.json` 与 `package-rules.json`；F072E 4 个封装通过方向/引脚校验
- 实现 `readiness.json`、`handoff-manifest.json`、临时目录原子替换
- 阶段 2 不包含 SDK template-contract（属于阶段 4B）

### 阶段 3：验证与确定性

- `pnpm template:verify --series mcu/puya/py32f072e --sources-root <raw-root> --root build/template-handoff` 通过
- 删除输出后连续导出两次，`handoff-manifest.json` 与全部文件逐字节一致
- 负向用例：缺 pins / AF 冲突 / 重复脚号 / 非法方向 / nvic 重号 / 未知实例名 / DMA 引用缺失 / clock 断引用 / SDK 摘要不符 / 缺 sources.json / 缺必需文件 / schema 不符均失败且不留下半成品
- 检查产物不含 research 路径、不读取 `V3_ROOT`、不依赖外部 `data/` 绝对路径
- 可选离线人工对账：用 research `artifacts/facts/PY32F072E` 对照并记录差异；**不进入命令、测试或 CI**
- 知识包回归：`pnpm knowledge:build --series mcu/puya/py32f072e`、`pnpm knowledge:verify --series mcu/puya/py32f072e`、`pnpm knowledge:test --series mcu/puya/py32f072e`、`pnpm assets:test`、`pnpm generator:test` 保持通过

### 阶段 4A：V3 适配层（硬件交接）

- 按 §2 清单修改 V3 侧：`tools/knowledge-fact-loader.cjs`（新 handoff 读取）、`add-chip-status.cjs`、`creation-readiness-gate.cjs`、`sync-chip-v3.cjs`、`assemble-ui.cjs`、`add-chip-stages.json`、`local-paths` 示例与 skills/stages 文档、对应测试夹具
- SDK 语义合同由 `chip-knowledge-research facts local-sdk-contract` CLI 生成到 V3 本地缓存后以 `local_sdk_fallback` 读取（显式过渡依赖，记录 research 版本与 SDK 摘要），并显式 `review_required=true`；不得把 fallback 当 published contract；阶段 4B 必须删除该依赖
- 更新 V3 的 facts/base gate：`node tools/add-chip-status.cjs --series PY32F072E --json` 的 `facts`、`base` 为 `done`；`node tools/sync-chip-v3.cjs --base-only --series PY32F072E` 退出 0
- 对 F072E 现有 V3 产物做基线对比：生成的 `v3/chip/PY32F072E/<chip>/{info,nvic}.cjs` 与仓库基线一致（或在批准的预期差异清单内）；`pins.cjs` 保持仓库维护并通过 pins 校验
- 运行 V3 相关测试（`test_add_chip_status`、`validate_v3_series_ui_status`、`test-knowledge-fact-loader`、`test-creation-readiness-gate`、`run_load_build_smoke_test_f072e_usart_rx` 等）并记录结果

### 阶段 4B：puya SDK facts 与 template-contract（移除 fallback）

- 在 puya 增加 SDK 结构与语义事实导出：`sdk/<ver>/manifest.json` 扩展、`indexes/`、`template-contract/<IP>.json`（`facts.api/macros/validators/types/examples`、`template_projection.dependencies`、`evidence_refs`）、`cmsis/irqs.json`
- V3 适配层优先使用 puya published contract；仅缺合同 IP 才允许 `local_sdk_fallback` 且保留 `review_required`
- 验收：`tools/knowledge-fact-loader.cjs` 能解析 puya 合同，V3 的 IP matching/deep audit/RCC 审计不再读取 research facts；所有原来使用 research facts 的 V3 测试改用 puya 交接夹具

### 阶段 5：`local_only` 系列与知识包发布

- F415 为 `local_only`：结构完整时正常导出，`readiness.status: ready` 但 `automation: review_required`；存在非冲突缺口时使用 `--allow-incomplete` 导出 preview（`complete:false`、`status:preview`）；`template:verify --allow-incomplete` 通过；V3 不得将其当作 `auto_allowed` 芯片添加
- 知识包发布：清理旧 `build/release/puya-studio-assets`，重新 `assets:pack`；F072E 当前重建指纹与已发布 0.1.42 不同，发布前先 `assets:rev` 提升版本，不覆盖原归档
- 保持知识包与模板交接产物彼此隔离，不互相打包

## 8. 验收标准

1. 仅存在 `chip-knowledge-puya` + 原厂资料目录 + 工具链时，`template:export/verify` 独立完成 F072E 硬件交接产物并通过全部正向/负向校验。
2. 交接产物不出现 research 路径或旧 facts 文件命名，不依赖 `V3_ROOT`；SDK 摘要由 `--sources-root` 实算并通过。
3. 重复导出（无时间戳）逐字节一致；manifest 不包含自身且所有其他文件校验通过。
4. 阶段 4A 门禁：`add-chip-status` 的 facts/base 为 `done`、`sync-chip-v3 --base-only` 退出 0、现有 F072E info/nvic/pins 回归通过；SDK 合同为明确的 `local_sdk_fallback` + review 状态。
5. 阶段 4B 门禁：puya 生成 SDK template-contract，V3 contract loader 在无 `local_sdk_fallback` 的情况下通过 IP matching/deep audit/RCC 回归。
6. 知识包链路回归通过；F072E 发布版本提升后重新打包，F415 仅以 preview 存在。

## 9. 本轮修订记录

- 增加 V3 消费侧契约清点与方案 B 决策；将 SDK template-contract 单列为阶段 4B
- 移除 `generatedAt`，明确 manifest 自引用排除与逐字节确定性
- 分离结构完整性、coverage 覆盖度、`distribution`、`--allow-incomplete` 语义
- 命令签名增加必需 `--sources-root`，复用现有 sources 摘要校验
- 补齐 `parameterOverrides`/`removedParameters`、`description`、NVIC 白名单、四向引脚方向、`parameters.json` 自包含、证据范围、字段映射、readiness 检查项
- 将 research 对账标为离线可选；命令风格统一为无 `--`；验收改为可执行 gate 与基线对比
