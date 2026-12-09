---
name: publish-mcu-knowledge
description: Use when packaging, publishing, or verifying a release of an MCU Studio 知识包 from chip-knowledge-puya, including 7z artifacts, vendor catalog, and platform Releases.
---

# 发布 MCU Studio 知识包

在 `chip-knowledge-puya` 仓库根目录操作。新发布流程使用 `pnpm assets:pack` 和 `pnpm assets:publish`；知识包与工程模板分别发版。只打包、预检或核对现有发布的请求使用本地命令或只读接口。

## 确认产物

1. 确认系列、版本和来源。用户说「刚测过的包」时，用测试所用归档的 SHA-256 与待发归档比较。用户说「最新版」时，结合该系列的 `module.json`、`data/manifest.json` 和实际产物确认版本。默认输出目录可能仍指向旧版本。
2. 发布目录应包含 `vendor-catalog.json`、`knowledge/<skillId>-<version>.7z` 和 `preflight/preflight-summary.json`。只有单独归档时，从对应的已构建 Skill 生成带目录与预检回执的发布产物。测试过的产物以原有的归档和内容指纹为验收依据。
3. 对 `build/knowledge-skills` 中的构建产物运行 `pnpm knowledge:verify --series $mcuSeries`。需要从最新源码生成时，先运行 `pnpm knowledge:build --series $mcuSeries` 再校验。构建会重新导出系列数据，复用已核实的成品可以保留已测试的内容。
4. 需要制备发布产物时，使用 `node tools/build/pack-studio-assets.mjs --series $mcuSeries --out $mcuArtifacts --format 7z`。为 `$mcuArtifacts` 选择新的目录，打包脚本会清空指定的输出目录。若以已核实的解包目录为输入，加 `--skill-dir $mcuTestedSkillDir` 并核对重打包后的 SHA-256。7z 为默认格式，明确需要 ZIP 时使用 `--format zip`。

## 发布

首次发布使用基础版本，不运行 `assets:rev`；之后同一基础版本内容更新先运行 `pnpm assets:rev`（知识包）或 `pnpm assets:rev:template`（模板）。发布前先做 dry-run：

```powershell
pnpm assets:publish --dry-run --release-base-url <HTTPS 发布根地址> --artifacts $mcuArtifacts
```

正式发布按目标平台执行，凭据只从本机环境读取：

```powershell
pnpm assets:publish --platform github --repository <owner/repo> --artifacts $mcuArtifacts
pnpm assets:publish --platform gitcode --repository <owner/repo> --artifacts $mcuArtifacts
pnpm assets:publish --platform gitee --repository <owner/repo> --artifacts $mcuArtifacts
```

- 首次发布必须显式加 `--allow-new`；之后由 `publish-release` 合并仓库根 `vendor-catalog.json`。
- GitCode 使用 `GITCODE_TOKEN`，GitHub 使用 `GITHUB_TOKEN`，Gitee 使用 `GITEE_TOKEN`；不要把令牌写入仓库。
- 同版本同内容幂等成功；同版本不同内容拒绝发布，必须先提升内部修订。
- 旧版本条目和归档不自动删除；下架只移除目录条目，归档保留以便旧工程恢复。

## 验收

检查仓库根 `vendor-catalog.json` 中的目标版本、内容指纹、归档格式、字节数、SHA-256 和 HTTPS 下载地址；匿名下载归档并核对大小与 SHA-256。记录平台、仓库、Tag、知识包版本、模板版本、目录与下载验证结果。只校验了本地产物或只传了附件时，报告实际完成的阶段。
