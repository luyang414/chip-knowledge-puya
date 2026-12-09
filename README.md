# 普冉 MCU 知识仓

本仓维护普冉 MCU **各系列**的知识包、固件工程模板和发布配置。仓库从通用厂商仓快照创建，通用工具和制作 Skill 随仓固定；各系列源码、生成器和发布入口在本仓独立维护。当前已发布 PY32F072E，后续普冉系列按同一套结构加入。

远程仓库：`https://github.com/luyang414/chip-knowledge-puya`

## 系列范围

当前已发布系列：

- 系列：`PY32F072E`
- 料号/封装：`PY32F072C1BT7-E`（LQFP48）、`PY32F072C1BU7-E`（QFN48）、`PY32F072K3BU7-E`（QFN32）、`PY32F072R1BT7-E`（LQFP64）
- 知识包：`kb-mcu-puya-py32f072e`，身份 `puya.py32f072e`
- 工程模板：`vendors/puya/project-generate/template.json`，模板默认覆盖普冉所有系列；当前支持组合以 `supports[]` 为准

后续普冉系列从 `templates/series/` 登记，放在 `knowledge/mcu/puya/<series>/`；已有系列不因新增系列改变。F040E 等历史资料只用于追溯，不进入当前生产构建。

## 版本与指纹

工程模板 `0.2.11` 是当前模板版本；`0.2.10` 是首个对外发布归档，归档 SHA-256 `84ddfe3a5263aafe05e4e2f6ef2a926a69d95c3a7a01bd07f3a0be1e10f64867`，内容指纹 `sha256:84a02c78118d6f65a0406d56e34770bc6614d007c2bd52866f56016d1e674c84`。`0.2.11` 调整了模板标题和系列范围说明，归档 SHA-256 `30c668d36a8ec098920da3f9ed79dcdb4d3fe73fd468cf2fb7582a1a833c92cd`，内容指纹 `sha256:f2c8e9910d43c9df49aa08a6117418c5c195e3d9119d7f692f65ab9e99e9d9e6`；发布前按 `assets:rev:template` 流程复核。知识包 `0.1.42` 归档 SHA-256 `a7d33b888f771761c291d62e4293eb17a2fbc8c18fc033d1294c255bdcef0e3d`，内容指纹 `sha256:badf2df9a455947544af1869a44f0f2959a59c9bde18d55981f5e2703db65e46`。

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

`assets:rev --template` 只提升工程模板版本，`assets:rev` 只提升知识包版本，两者互不影响。首次发布使用 `--allow-new` 创建仓库根 `vendor-catalog.json`；之后目录由 `publish-release` 累积维护。发布前按 [普冉制作指南](.agents/skills/produce-mcu-knowledge/references/puya.md) 和 [publish-mcu-knowledge](.agents/skills/publish-mcu-knowledge/SKILL.md) 完成候选复核、归档校验和目录条目检查。凭据只从本机环境变量读取，不提交到 Git。

## build 目录约定

`build/` 是 Git 忽略的本机构建区，只保留两类标准输出：

- `build/knowledge-skills/<skill_id>/`：知识包构建结果
- `build/release/<vendor>-studio-assets/`：当前发布包（默认 `puya-studio-assets/`），包含 `knowledge/`、`template/`、`preflight/`、`vendor-catalog.json` 和发布回执

默认命令只写上述目录；临时对比请显式使用 `--out` 指到仓库外或临时目录，不在 `build/` 下累积多个日期/测试目录。

## Studio 打开与授权

在 Studio 中用「打开项目」打开本仓后，需要在工作区外的 `MCU_PREFERENCE_DIR/project-resource-grants.json` 登记 `AGENTS.md`、`.agents/skills/produce-mcu-knowledge/SKILL.md` 和 `.agents/skills/produce-mcu-knowledge/references/puya.md` 的规范路径与小写 SHA-256。授权摘要变化后重新登记；没有授权时 Studio 只能使用内置通用 Skill，不会读取本仓的普冉制作指南。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `knowledge/mcu/puya/<series>/` | 各系列源码、数据、脚本、测试和 Skill；当前为 `py32f072e/` |
| `vendors/puya/project-generate/` | 普冉工程生成器、Core/IDE 布局、模板清单和测试 |
| `.agents/skills/` | 标准制作 Skill、普冉指南和发布 Skill |
| `tools/`、`viewer/` | 通用构建、复核、打包、上传和 Viewer |
| `references/peripherals/` | 跨厂商外设参考库 |
| `templates/series/` | 新系列登记骨架 |
| `docs/template-source.md` | 创建本仓的通用快照版本、来源提交和清单摘要 |

[文档目录](docs/README.md) · [知识库目录](knowledge/README.md) · [打包与产物](docs/packaging.md) · [发布到远程](docs/publishing.md)

## 验证边界

知识包和工程模板是两份独立归档。构建回执、Viewer 批次、Studio 安装与工程绑定、原生编译和实板行为分别保留；`pnpm generator:test` 只证明生成器静态契约和布局，不替代真实工具链编译或板测。
