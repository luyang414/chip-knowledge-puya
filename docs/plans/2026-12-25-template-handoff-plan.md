# 普冉仓结构化交接计划（面向模板添加）

日期：2026-12-25

目标：以 `chip-knowledge-puya` 现有结构化数据为唯一事实源，生成一套独立、规范化、可校验的“模板交接”产物，供 `chip-template-generate-v2` 做芯片添加；知识包发布到 `mcustudio-harness` 继续保留为另一条独立输出链路。

本计划不再沿用 `chip-knowledge-research` 的 `artifacts/facts/` 文件结构和字段命名，也不把 research 作为运行依赖。

## 1. 两条输出链路

| 链路 | 消费者 | 事实源 | 产物 |
| --- | --- | --- | --- |
| 知识包 | `mcustudio-harness` | `knowledge/mcu/puya/<series>/data` + `sources.json` | `build/knowledge-skills/<skill_id>/`、`build/release/<vendor>-studio-assets/` |
| 模板交接 | `chip-template-generate-v2` | 同上 | `build/template-handoff/<series>/`（新增） |

约束：

- 两条链路都只从 series 源码和原厂资料生成，不读取其他仓库。
- 模板交接不依赖 V3 模板源码、`V3_ROOT`、UI 文件或 `export*.cjs` 的反向导出。
- 知识包链路保持不变；现有 `export*.cjs` / `compare-v3.cjs` 仅保留为可选交叉验证工具，不进入默认流程。

## 2. 事实源与规范化原则

事实源（按优先级）：

1. `knowledge/mcu/puya/<series>/data/**`：`manifest.json`、`clock.json`、`coverage.json`、`evidence-map.json`、`devices/<chip>/{info,pins,ips,nvic,dma}.json`、`ips/**`、`middleware/**`、`project/profiles/<SERIES>.json`。
2. `knowledge/mcu/puya/<series>/module.json`、`sources.json`。
3. `knowledge/mcu/puya/<series>/data/evidence-map.json` 与各 README 中的来源定位；原厂资料只作校验来源，不由模板交接命令重新解析。

规范化原则：

- **单一事实源**：命令只做确定性转换、派生和校验，不改写 `data/`；`data/` 中的原始字段保持在原位和原语义。
- **新契约**：模板交接产物使用独立格式 `puya-mcu-template-handoff/1`，不复用 research facts 的文件布局、字段名或版本号。
- **显式派生**：任何由 `data/` 派生出的字段（如引脚方向、包几何、别名归一化）都写入 `derived` 或 `warnings`，保留原始值，不允许静默猜测。
- **失败关闭**：缺少必需数据、摘要不符、引脚/中断/DMA/时钟引用不一致时命令失败，不输出半成品。
- **确定性**：JSON 以 UTF-8、LF、固定键排序输出；产物清单记录每个文件 SHA-256，重复运行结果一致。

## 3. 新增产物结构

命令（名称待实现时固定）：

```powershell
pnpm template:export -- --series mcu/puya/py32f072e --out build/template-handoff
pnpm template:verify -- --series mcu/puya/py32f072e --root build/template-handoff
```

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
  sdk/<version>/
    manifest.json
  schemas/
    handoff.schema.json
```

### 3.1 `handoff-manifest.json`

- `format`: `puya-mcu-template-handoff/1`
- `schemaVersion`: `1`
- `series`、`vendor`、`subject`
- `sdk`: 版本、来源 ID、`sha256-tree` 摘要、SDK 根相对路径
- `parts`: `{ id, package, pinCount }[]`
- `generatedAt`（仅用于人工查看，不参与校验摘要）
- `files`: 相对路径 → `{ sha256, bytes }`
- `complete`: `true`（存在错误时命令失败，不生成清单）
- `warnings`: 派生项或需要维护者确认的差异列表

### 3.2 `series.json`

从 `module.json`、`sources.json`、`data/manifest.json`、`data/project/profiles/<series>.json` 归一化：

- 系列身份、厂商、可交付范围（`local_only` / `distributable`）
- 全部料号与封装、封装引脚数
- SDK 版本、驱动头文件/启动文件/链接脚本来源、支持的工具链和库
- 设备/系列产品信息摘要（源自 `info.json` 与 profile）
- 来源登记：`sources.json` 中的 source id、kind、version、sha256/tree digest

### 3.3 `chips/<chip>/info.json`

合并 `devices/<chip>/info.json` 与 `project/profiles/<series>.json` 中对应 part：

- `chip`、`series`、`vendor`、`package`、`packagePinCount`、`core`
- `flashKb`、`ramKb`、`ioCount`、`maxFrequencyMhz`
- `supportedLibraries`、`device`、`memory`（flash/ram 字节）
- `startupFiles` / `linker`（按工具链列出源相对路径与目标路径）
- `sdkVersion`

保留原始字段命名映射说明，不把 V3 的 `info.cjs` 结构直接搬入 source data。

### 3.4 `chips/<chip>/pins.json`

从 `devices/<chip>/pins.json` 规范化并补充模板添加所需的包几何信息：

```json
{
  "chip": "PY32F072R1BT7-E",
  "package": {
    "name": "LQFP64",
    "family": "LQFP",
    "pinCount": 64,
    "geometry": { "type": "quad", "size": 64 }
  },
  "pins": [
    {
      "number": 1,
      "pad": "PF9",
      "port": "GPIOF",
      "gpioPin": "GPIO_PIN_9",
      "direction": "left",
      "fixedFunctions": [],
      "alternateFunctions": [
        { "signal": "SPI1_SCK", "af": 8, "macro": "GPIO_AF8_SPI1" }
      ],
      "additionalFunctions": [],
      "raw": { "functions": [] }
    }
  ]
}
```

特殊处理：

- **引脚方向**：puya 的 `pins.json` 不含 `dir`；按封装类型和 `pinCount` 确定性派生 `left/right/up/down/top/bottom`，推导规则写入契约文档和 `derived` 字段。
- **固定功能与复用功能**：按 `functions[]` 中是否带数值 `af` 分到 `alternateFunctions` 与 `fixedFunctions`；原始 `signal/value/sharedGroup` 保留在 `raw`。
- **信号别名**：V3 需要的历史别名（如 `RCC_MCO*`、`CAN/FDCAN`、I2C/I2S/ADC 通道命名差异）在新契约中通过 `aliases` 显式登记；无法匹配的别名不静默丢弃，记录到 `warnings` 或失败。
- **包身份**：`pad`、`port`、`gpioPin` 统一格式；不同封装复用同一 `pad` 但不同脚位时按封装隔离，不跨封装合并引脚表。
- **冲突检查**：同一封装内 `number` 与 `pad` 唯一，`af` 必须为整数且在约定范围内（`0..15`）。

### 3.5 `chips/<chip>/peripherals.json`

合并 `devices/<chip>/ips.json`、`coverage.json`、`data/ips/**` 和 `evidence-map.json` 相关引用：

- `instances`: 按实例列出的 `ipType`、`profile`、`rcc`（`enableRegister`、`enableBit`、`source`、`halEnable`、`llEnable`）
- `ipTypes`: 按外设类型汇总实例、是否覆盖、覆盖状态与缺口
- `capabilities`: `partial` / `covered` / `not_covered` 与 `gaps`
- `parameterCatalog`: 指向本仓 `data/ips/<IP>/parameters.json` 的引用（不复制副本或按需内联，规则在实现前固定）
- 实例引用的状态必须能回溯到 `data` 文件和来源登记。

### 3.6 `nvic.json` 与 `dma.json`

- `nvic.json`：保留中断名、编号、标签、关联实例；校验编号唯一、`number` 与 `instances` 均存在；输出排序后的向量表。
- `dma.json`：规范化为 `channels` 与 `requests`（按实例分组）；保留 `request/direction/transfer/hal/ll/handleField/channels`；校验 channel 名与 `dma.channels` 一致、请求不重复、实例存在。
- 两个文件只引用本芯片/系列数据，不依赖 V3 模板生成结果。

### 3.7 `clock.json` 与 `evidence.json`

- `clock.json`：以 `data/clock.json` 为主，输出规范化节点、选项、消费者路径、公式与 gaps；节点 id、引用关系、`inid`/`source` 全部校验；保留原始字段，不嵌入 V3 的 UI 控件配置。
- `evidence.json`：汇总 `data/evidence-map.json` 与 `sources.json`，为规范化产物提供统一的 `sourceId + locator + sha256` 引用表；用于要求可追溯的字段与后续 reviewer 核对。

### 3.8 `chips/<chip>/readiness.json`

模板添加门禁结果，至少包含：

- `ready` / `blocked`
- `checks`: 各结构性检查项（info、pinout、AF、clock、nvic、dma、profile、sources）
- `missingFacts`、`conflicts`、`warnings`
- 只有全部必需项通过时才允许 `complete: true`；`local_only` 系列不因此冒充可发布知识包。

### 3.9 `sdk/<version>/manifest.json`

- SDK 版本、source id、tree digest（来自 `sources.json`）
- profile 中的 drivers/include/startup/linker 相对路径
- SDK 文件树摘要与校验结果
- 可选 device pack 信息（如 profile 中存在）

## 4. 与 `chip-template-generate-v2` 的对接方式

不在 puya 中复制 V3 的 `info.cjs`/`nvic.cjs`/`pins.cjs` 生成逻辑，也不把 V3 UI 配置回灌到 puya；puya 只提供稳定的交接产物。

V3 侧后续只做一次适配：

1. 在 `chip-template-generate-v2` 增加读取 `puya-mcu-template-handoff/1` 的加载器/适配器（替换或包裹现有 `knowledge-fact-loader.cjs` 与 `sync-chip-v3` 对 `knowledgeFactsRoot` 的读取）。
2. `local-paths.json` 的 facts 路径指向 puya 输出根（或由命令显式传入 `--handoff-root build/template-handoff`）。
3. V3 的 facts 阶段只校验 puya 的 `handoff-manifest.json`、`readiness.json` 和逐文件摘要，不再要求 research 的 `facts-manifest.json`、`info-facts.json`、`fact-resolution.json` 等旧文件。
4. 保留 V3 自己的 `v3/chip/<SERIES>/` 生成、UI/Code Owner 匹配、RCC/时钟和回归验证。

迁移期先用 F072E 验证 puya 交接产物能驱动 V3 完成一个系列添加；F415 为 `local_only`，仅作为第二系列验证，不进入正式发布。

## 5. 实施步骤

### 阶段 1：契约与命令骨架（先做）

- 新增 `docs/template-handoff-spec.md`（字段语义、派生规则、别名表、校验规则、JSON Schema 位置）
- 新增 `schemas/handoff.schema.json` 及子对象 schema
- 新增 `tools/template/export.mjs`、`tools/template/verify.mjs`
- `package.json` 增加 `template:export`、`template:verify`
- 输入只读取 `module.json`、`sources.json`、`data/**`；不读取 `V3_ROOT`、research 路径

### 阶段 2：F072E 规范化输出

- 实现 `series.json`、`info.json`、`pins.json`、`nvic.json`、`dma.json`、`clock.json`、`evidence.json`
- 实现 `peripherals.json` 与 `sdk/<version>/manifest.json`
- 固化特殊处理：引脚方向/包几何派生、信号别名、原始字段保留、证据引用
- 实现 `readiness.json` 与 `handoff-manifest.json` 的完整校验

### 阶段 3：验证与对账

- `pnpm template:verify --series mcu/puya/py32f072e --root build/template-handoff` 通过
- 删除 `build/template-handoff` 后重复导出，逐字节一致（确定性）
- 用现有 F072E `data/` 与 research 的 `artifacts/facts/PY32F072E` 做一次性人工对账，记录差异和裁定，不把 research 作为运行或测试依赖
- 负向用例：缺引脚、AF 冲突、nvic 重号、DMA 引用缺失、SDK 摘要不符、缺失 `sources.json` 均失败关闭
- 确认知识包链路（`knowledge:build/verify/test`、`assets:test`、`generator:test`）保持通过

### 阶段 4：接入 V3 与清理旧路径

- 在 `chip-template-generate-v2` 实现 `puya-mcu-template-handoff/1` 读取适配器并跑通 F072E 添加流程
- 文档、示例和 `local-paths` 不再引用 `chip-knowledge-research` 的 facts 目录
- `export*.cjs` / `compare-v3.cjs` 保持可选跨仓验证，不参与默认导出

### 阶段 5：`local_only` 系列与发布

- F415 走相同 `template:export/verify` 输出，标注 `local_only` 与未完成检查
- 知识包发布前清理 `build/release` 重新 `assets:pack`；内容变化按 `assets:rev` 提升版本后再发布

## 6. 验收标准

1. 仅存在 `chip-knowledge-puya` + 原厂资料目录 + 工具链时，`template:export/verify` 能独立生成并校验 F072E 交接产物。
2. 交接产物不包含 research 路径、旧 facts 文件命名和 `V3_ROOT` 依赖。
3. `handoff-manifest.json` 的每个文件摘要可复验，重复导出字节一致。
4. `chip-template-generate-v2` 使用交接产物能完成至少一个系列添加的 facts/base 阶段，且不读取 research 目录。
5. 知识包链路回归通过，发布目录不再混入模板交接产物。
