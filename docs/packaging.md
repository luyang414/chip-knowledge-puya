# 打包与产物

本页说明如何从系列源码生成知识包和工程模板，以及 Studio 发布目录应包含什么。发布到 GitHub、GitCode 或 Gitee 见[发布到远程](publishing.md)。

## 前置条件

- 使用仓库根目录的 pnpm 命令，先执行 `pnpm install --frozen-lockfile` 和 `pnpm knowledge:doctor`
- 系列源码位于 `knowledge/mcu/puya/<series>/`；当前已发布系列是 `PY32F072E`
- `knowledge:prepare` 的 `--sources-root` 指向原厂资料根。`knowledge:build` 的同名参数指向准备命令生成的整理资料根
- 原厂手册和 SDK 留在 Git 忽略目录或外部目录。PDF 片段提取使用 Python 3 和 PyMuPDF `1.28.0`；Office 表格提取使用 Python 3 和 `openpyxl`
- F415 的完整系列解析流程使用 `pnpm knowledge:parse`（见 [F415 制作说明](../knowledge/mcu/puya/py32f415/README.md)）
- `module.json.skill.version` 必须等于 `data/manifest.json.version`；模板版本由 `template.json.version` 独立维护

## 1. 构建知识包

```powershell
$raw = '<PY32F072E 原厂资料目录>'
$sources = 'build/sources/py32f072e'
pnpm knowledge:prepare --series mcu/puya/py32f072e --sources-root $raw --out $sources
pnpm knowledge:build --series mcu/puya/py32f072e --sources-root $sources
pnpm knowledge:verify --series mcu/puya/py32f072e
pnpm knowledge:test --series mcu/puya/py32f072e
```

输出到：

```text
build/knowledge-skills/kb-mcu-puya-py32f072e/
```

新增普冉系列时，从 [`templates/series/`](../templates/series/) 建立登记，不要复制或改写通用工具。

## 2. 生成 Studio 发布目录

确认 `build/knowledge-skills/` 中已有 `template.json` 的 `supports[]` 所列系列的常规包后执行：

```powershell
pnpm assets:pack
```

默认输出：

```text
build/release/puya-studio-assets/
├─ knowledge/
├─ template/
├─ preflight/
├─ knowledge-reviews.fragment.json
├─ release-receipt.json
└─ vendor-catalog.json
```

`vendor-catalog.json` 中的归档地址是相对于发布目录的相对路径；发布时由 `assets:publish` 上传并替换为平台 HTTPS 地址。

临时对比或试验打包时，显式指定仓库外的输出目录，不要在 `build/` 下累积多个测试目录：

```powershell
pnpm assets:pack -- --out <仓库外的临时目录>
```

## 3. 打包前检查

```powershell
pnpm generator:test
pnpm assets:test
```

需要确认的内容：

- 知识包和模板各自只有一个当前版本
- `vendor-catalog.json` 同时包含 knowledge 和 project-template 条目
- 两个归档的 SHA-256、字节数和 `release-receipt.json` 一致
- `preflight/preflight-summary.json` 为通过状态

知识包或模板内容发生变化时，先提升对应版本：

```powershell
pnpm assets:rev           # 只提升知识包版本
pnpm assets:rev:template  # 只提升工程模板版本
```

两者互不影响；版本变化后再重新执行 `pnpm assets:pack`。

## 4. 目录约定

`build/` 是 Git 忽略的本机构建区，标准目录包括：

- `build/sources/<series>/`
- `build/knowledge-skills/<skill_id>/`
- `build/release/<vendor>-studio-assets/`

不要把 `build/`、临时输出、原始 PDF、SDK 或令牌提交到 Git。
