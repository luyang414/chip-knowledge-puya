# 厂商制作指南

本仓是普冉厂商仓，只维护 **PY32F072E** 一个系列。可以在 MCU Studio、Codex 或 Claude Code 中打开；Studio 需要按工作区外的项目资源授权登记 `AGENTS.md`、制作 Skill 和普冉指南。根目录 [AGENTS.md](../AGENTS.md) 登记协作规则，[普冉制作指南](../.agents/skills/produce-mcu-knowledge/references/puya.md) 给出本仓的实际入口。

## 系列知识包

系列源码在 `knowledge/mcu/puya/py32f072e/`。`module.json` 登记四个料号、封装和构建输入；`sources.json` 位于同目录（如存在）或在模块登记中声明。构建前准备包含 `manifest.json` 的整理资料根，以及带有 `v3/chip/PY32F072E/ide.cjs` 的 V3 模板源码根。

```powershell
$sources = '<PY32F072E 已整理资料目录>'
$template = '<V3 模板源码根目录>'
pnpm knowledge:build --series mcu/puya/py32f072e --sources-root $sources --template-root $template
pnpm knowledge:verify --series mcu/puya/py32f072e
pnpm knowledge:test --series mcu/puya/py32f072e
```

外设参考库在 `references/peripherals/`；系列缺口和覆盖状态以 `data/coverage.json` 为准。制作外设专项前先使用对应版本的参考数据，并通过系列查询核实物号、封装和实例差异。

## 固件工程模板

生成器和 Core/IDE 布局在 `vendors/puya/project-generate/`。模板的 `template.json` 是支持组合的唯一清单，必须与知识包 profile、SDK 和生成器测试保持一致。

```powershell
pnpm generator:test
```

## 复核与发布

候选知识包通过 `pnpm review:serve` 打开 Viewer 批次，由维护者确认。两类归档用以下命令生成，发布前先做 dry-run：

```powershell
# 首次发布：基础版本，不加修订
pnpm assets:pack
pnpm assets:publish --dry-run --release-base-url <HTTPS 发布根地址>

# 同一基础版本内容更新：先提升内部修订
pnpm assets:rev        # 只提升知识包版本
pnpm assets:rev:template  # 只提升工程模板版本
pnpm assets:pack
pnpm assets:publish --platform github --repository <owner/repo>
```

发布细节见 [publish-mcu-knowledge](../.agents/skills/publish-mcu-knowledge/SKILL.md)。凭据只放在本机 `env/` 或外部环境文件，不进入 Git；原始 PDF、SDK 和受限模板源码留在外部输入目录。

## 验收边界

每个交付归档都要检查根目录 `manifest.json`、`SKILL.md`、引用、内容指纹和 SHA-256。Studio 安装、工程绑定、会话 Skill 加载、原生编译和实板结果分别记录，不以静态生成回执替代真实编译或板测。
