# 普冉 PY32F072E 厂商仓

本仓维护普冉 **PY32F072E** 系列的知识包、固件工程模板和发布配置。仓库从通用厂商仓快照创建，通用工具和制作 Skill 随仓固定；普冉系列源码、生成器和发布入口在本仓独立维护。

远程仓库：`https://github.com/luyang414/chip-knowledge-puya`

## 系列范围

- 系列：`PY32F072E`
- 料号/封装：`PY32F072C1BT7-E`（LQFP48）、`PY32F072C1BU7-E`（QFN48）、`PY32F072K3BU7-E`（QFN32）、`PY32F072R1BT7-E`（LQFP64）
- 知识包：`kb-mcu-puya-py32f072e`，身份 `puya.py32f072e`
- 工程模板：`vendors/puya/project-generate/template.json`，支持组合以 `supports[]` 为准

本仓不维护 F040E 或其他普冉系列的生产源码。F040E 的历史资料只用于追溯，不进入本仓构建和回归。`references/peripherals/` 是通用外设参考库；其中 `sourceContext: PY32F420` 等标注只表示参考参数的来源模板，不代表本仓支持该系列。

## 版本与指纹

工程模板 `0.2.10` 是本仓首个对外发布归档。迁移基线的 `0.2.9` 只在本地做过试包，未对外发布；本仓从生成器移除 F420 示例夹具后，模板归档为 26 个文件，SHA-256 `84ddfe3a5263aafe05e4e2f6ef2a926a69d95c3a7a01bd07f3a0be1e10f64867`，内容指纹 `sha256:84a02c78118d6f65a0406d56e34770bc6614d007c2bd52866f56016d1e674c84`。后续复用 `0.2.10` 时必须保持该指纹；内容变化按新版本处理。知识包 `0.1.42` 归档 SHA-256 `a7d33b888f771761c291d62e4293eb17a2fbc8c18fc033d1294c255bdcef0e3d`，内容指纹 `sha256:badf2df9a455947544af1869a44f0f2959a59c9bde18d55981f5e2703db65e46`。

## 快速开始

准备 Node.js、pnpm、包含 `manifest.json` 的 PY32F072E 整理资料根，以及包含 `v3/chip/PY32F072E/ide.cjs` 的 V3 模板源码根。原始 PDF、SDK 和受限模板源码放在 Git 忽略目录或外部目录。

```powershell
pnpm install --frozen-lockfile
$sources = '<PY32F072E 已整理资料目录>'
$template = '<V3 模板源码根目录>'
pnpm knowledge:build --series mcu/puya/py32f072e --sources-root $sources --template-root $template
pnpm knowledge:verify --series mcu/puya/py32f072e
pnpm knowledge:test --series mcu/puya/py32f072e
pnpm generator:test
```

## 打包与发布

```powershell
# 首次发布：基础版本，不加修订
pnpm assets:pack
pnpm assets:publish --dry-run --release-base-url <HTTPS 发布根地址>

# 同一基础版本内容更新：先提升内部修订
pnpm assets:rev
pnpm assets:pack
pnpm assets:publish --platform github --repository <owner/repo>
```

`assets:rev --template` 只提升工程模板版本，`assets:rev` 只提升知识包版本，两者互不影响。首次发布使用 `--allow-new` 创建仓库根 `vendor-catalog.json`；之后目录由 `publish-release` 累积维护。发布前按 [普冉制作指南](.agents/skills/produce-mcu-knowledge/references/puya.md) 和 [publish-mcu-knowledge](.agents/skills/publish-mcu-knowledge/SKILL.md) 完成候选复核、归档校验和目录条目检查。凭据只读本机 `env/`，不提交到 Git。

## Studio 打开与授权

在 Studio 中用「打开项目」打开本仓后，需要在工作区外的 `MCU_PREFERENCE_DIR/project-resource-grants.json` 登记 `AGENTS.md`、`.agents/skills/produce-mcu-knowledge/SKILL.md` 和 `.agents/skills/produce-mcu-knowledge/references/puya.md` 的规范路径与小写 SHA-256。授权摘要变化后重新登记；没有授权时 Studio 只能使用内置通用 Skill，不会读取本仓的普冉制作指南。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `knowledge/mcu/puya/py32f072e/` | F072E 系列源码、数据、脚本、测试和 Skill |
| `vendors/puya/project-generate/` | 普冉工程生成器、Core/IDE 布局、模板清单和测试 |
| `.agents/skills/` | 标准制作 Skill、普冉指南和发布 Skill |
| `tools/`、`viewer/` | 通用构建、复核、打包、上传和 Viewer |
| `references/peripherals/` | 跨厂商外设参考库 |
| `templates/series/` | 新系列登记骨架 |
| `docs/template-source.md` | 创建本仓的通用快照版本、来源提交和清单摘要 |

[文档目录](docs/README.md) · [知识库目录](knowledge/README.md)

## 验证边界

知识包和工程模板是两份独立归档。构建回执、Viewer 批次、Studio 安装与工程绑定、原生编译和实板行为分别保留；`pnpm generator:test` 只证明生成器静态契约和布局，不替代真实工具链编译或板测。
