# 普冉 MCU 知识仓

普冉（Puya）MCU 知识库与固件工程模板仓库。仓库按系列组织，当前已发布 **PY32F072E**，后续普冉系列按同一结构加入。

[文档目录](docs/README.md) · [打包与产物](docs/packaging.md) · [发布到远程](docs/publishing.md)

## 当前支持

- **系列**：`PY32F072E`
- **料号/封装**：`PY32F072C1BT7-E`（LQFP48）、`PY32F072C1BU7-E`（QFN48）、`PY32F072K3BU7-E`（QFN32）、`PY32F072R1BT7-E`（LQFP64）
- **知识包**：`kb-mcu-puya-py32f072e`，身份 `puya.py32f072e`
- **工程模板**：`vendors/puya/project-generate/template.json`

工程模板默认面向普冉所有系列；当前支持的料号、封装、库类型和工具链组合以 `template.json` 的 `supports[]` 为准。新增系列从 [`templates/series/`](templates/series/) 登记，放到 `knowledge/mcu/puya/<series>/`，已有系列不因新增系列改变。

## 快速开始

需要 Node.js ≥ 20、pnpm、系列原厂资料、Python 3、PyMuPDF `1.28.0` 和 `openpyxl`。原厂手册和 SDK 放在 Git 忽略目录或外部目录。本仓单仓完成解析和知识库构建，不需要其他仓库；先运行环境预检：

```powershell
pnpm install --frozen-lockfile
pnpm knowledge:doctor

$raw = '<PY32F072E 原厂资料目录>'
$sources = 'build/sources/py32f072e'
pnpm knowledge:prepare --series mcu/puya/py32f072e --sources-root $raw --out $sources
pnpm knowledge:build --series mcu/puya/py32f072e --sources-root $sources
pnpm knowledge:verify --series mcu/puya/py32f072e
pnpm knowledge:test --series mcu/puya/py32f072e
pnpm generator:test
```

构建结果位于 `build/knowledge-skills/<skill_id>/`。按 [F415 制作说明](knowledge/mcu/puya/py32f415/README.md) 也构建 F415 常规包，备齐模板 `supports[]` 中各系列的构建结果后生成 Studio 发布目录。

```powershell
pnpm assets:pack
```

默认输出到 `build/release/<vendor>-studio-assets/`。

## 独立仓库边界

本仓独立完成原厂资料准备、解析、知识库生成、校验、复核和打包发布，不读取其他仓库的代码或产物。运行输入只包括本仓源码、通过 `--sources-root`（或 `RAW_ROOT`）传入的原厂资料目录，以及 Node.js/pnpm/Python 3/PyMuPDF/openpyxl 工具链。

V3 模板仓仅用于 `export*.cjs` 和 `compare-v3.cjs` 的可选交叉验证，不在 `knowledge:prepare`、`knowledge:build`、`knowledge:verify`、`knowledge:test`、`assets:pack` 的默认链路中。

## 模板交接（面向 chip-template-generate-v2）

本仓将按 `docs/template-handoff-spec.md` 输出独立的结构化交接产物 `build/template-handoff/<series>/`，以本仓 `data/` 为唯一事实源，供 `chip-template-generate-v2` 做芯片添加；不依赖 research 的 facts 布局，不读取 V3 模板源码。

```powershell
pnpm template:export --series mcu/puya/py32f072e --sources-root <原厂资料根> --out build/template-handoff
pnpm template:verify --series mcu/puya/py32f072e --sources-root <原厂资料根> --root build/template-handoff
```

当前 `template:export` / `template:verify` 已实现 `puya-mcu-template-handoff/1` 的 F072E/F415 结构化导出、SDK template-contract/CMSIS IRQ/索引导出与校验；V3 适配层读取 puya 合同，不再依赖 research facts。知识包链路保持独立不变。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `knowledge/mcu/puya/<series>/` | 各系列源码、数据、脚本、测试和 Skill |
| `vendors/puya/project-generate/` | 普冉工程生成器、Core/IDE 布局、模板清单和测试 |
| `.agents/skills/` | 制作、复核和发布 Skill |
| `tools/`、`viewer/` | 构建、复核、打包、发布和 Viewer |
| `references/peripherals/` | 跨厂商外设参考库 |
| `templates/series/` | 新系列登记骨架 |

## 文档

- [厂商制作指南](docs/vendor-production.md)：资料准备、知识包制作、工程模板和复核流程
- [打包与产物](docs/packaging.md)：构建、打包目录约定和打包前检查
- [发布到远程](docs/publishing.md)：GitHub、GitCode、Gitee Release 发布和目录提交
- [建仓快照来源](docs/template-source.md)：通用厂商仓快照版本、来源提交和清单摘要
- [单仓独立化计划](docs/plans/2026-12-25-repo-independence.md)：独立运行边界、命令入口和验收清单
- [模板交接计划](docs/plans/2026-12-25-template-handoff-plan.md)：面向模板添加的结构化交接契约与阶段计划
- [模板交接契约规范](docs/template-handoff-spec.md)：`puya-mcu-template-handoff/1` 字段、规则与校验语义

## 发布

已发布的知识包和工程模板见 [GitHub Releases](https://github.com/luyang414/chip-knowledge-puya/releases)。客户端使用的目录是仓库根目录的 [`vendor-catalog.json`](vendor-catalog.json)。

## 贡献

提交前请运行：

```powershell
pnpm generator:test
pnpm assets:test
```

制作、打包和发布流程分别见[厂商制作指南](docs/vendor-production.md)、[打包与产物](docs/packaging.md)和[发布到远程](docs/publishing.md)。

## 验证边界

知识包和工程模板是两份独立归档。构建回执、Viewer 批次、Studio 安装与工程绑定、原生编译和实板行为分别保留；`pnpm generator:test` 只证明生成器静态契约和布局，不替代真实工具链编译或板测。

## License

[MIT](LICENSE)
