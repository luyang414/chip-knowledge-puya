---
name: publish-mcu-knowledge
description: Use when packaging, publishing, or verifying a release of an MCU Studio 知识包 from chip-knowledge-puya, including 7z artifacts, GitCode Release attachments, and the desktop asset catalog.
---

# 发布 MCU Studio 知识包

在 `chip-knowledge-puya` 仓库根目录操作。复用 `tools/build/pack-studio-assets.mjs` 和 `pnpm assets:upload`。当前会话已有发布环境时沿用该环境，例如测试环境使用 `--env test --gitcode`。只打包、预检或核对现有发布的请求使用本地命令或只读接口。发布到生产环境以用户指定的目标为准。

## 确认产物

1. 确认系列、版本和来源。用户说「刚测过的包」时，用测试所用归档的 SHA-256 与待发归档比较。用户说「最新版」时，结合该系列的 `module.json`、`data/manifest.json` 和实际产物确认版本。默认输出目录可能仍指向旧版本。
2. 发布目录应包含 `catalog.json`、`knowledge/<skillId>-<version>.7z` 和 `preflight/preflight-summary.json`。只有单独归档时，从对应的已构建 Skill 生成带目录与预检回执的发布产物。测试过的产物以原有的归档和内容指纹为验收依据。
3. 对 `build/knowledge-skills` 中的构建产物运行 `pnpm knowledge:verify --series $mcuSeries`。需要从最新源码生成时，先运行 `pnpm knowledge:build --series $mcuSeries` 再校验。构建会重新导出系列数据，复用已核实的成品可以保留已测试的内容。
4. 需要制备发布产物时，使用 `node tools/build/pack-studio-assets.mjs --series $mcuSeries --out $mcuArtifacts --format 7z`。为 `$mcuArtifacts` 选择新的目录，打包脚本会清空指定的输出目录。若以已核实的解包目录为输入，加 `--skill-dir $mcuTestedSkillDir` 并核对重打包后的 SHA-256。7z 为默认格式，明确需要 ZIP 时使用 `--format zip`。

## 发布

测试环境的示例命令。将 `$mcuArtifacts` 设为本次已经核对的发布目录。先确认 dry-run 输出的资源、版本、格式和摘要符合预期。

```powershell
pnpm assets:upload --env test --gitcode --kind knowledge --artifacts $mcuArtifacts --dry-run
pnpm assets:upload --env test --gitcode --kind knowledge --artifacts $mcuArtifacts
```

- `--kind knowledge` 只处理知识包，即使发布目录同时包含工程模板。默认发布为 `PUBLISHED`，用户明确需要草稿时使用 `--draft`。GitCode 附件本身公开，内部草稿使用目标后台的附件上传路径。
- 脚本读取仓库 `env/` 中对应环境的私有配置，支持测试后台 HTTP。GitCode 使用配置中的仓库、已有发行版 Tag 和令牌。直接交由脚本读取，输出环境地址、状态或缺失的变量名即可。GitCode 路径会匿名下载并核对归档后登记外链，使用预检回执的 SHA-256 作为默认发布记录。分发标记沿用包清单。`local_only` 走本机发布。
- 已发布且身份、格式、附件一致的版本可以复用。同版本内容、格式或附件有差异时，保留现有版本，按新版本处理。遇到 401/403 时报告失败接口，401 可由脚本按现有登录配置刷新令牌，403 核对目标权限。
- 遇到后台版本列表或发布请求超时时，按[超时对账与重试](references/recover-test-publish.md)确认已完成的步骤，再继续剩余步骤。

## 验收

以配置中的 API 基址为前缀，匿名核对以下两个 GET 接口。

- `/app-api/studio-assets/v1/assets/{assetId}/releases/{version}` 返回 `PUBLISHED` 和预期的内容指纹、归档格式、字节数、SHA-256、下载地址。
- `/app-api/studio-assets/v1/catalog?archiveFormats=7z%2Czip` 包含预期版本和相同的下载元数据，并返回已登记的资料版本。目录查询需要声明 7z 支持，缺省参数只查 ZIP。

使用脚本本次的匿名下载校验回执。复用已发布版本时，实际匿名下载并校验字节数和 SHA-256。记录目标环境、知识包和版本、发布 ID（已有时）、目录与下载验证结果以及链接。只校验了本地产物或只传了附件时，报告实际完成的阶段。
