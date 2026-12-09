# 普冉 MCU 制作指南

本仓按系列组织普冉 MCU 知识库，当前生产系列是 **PY32F072E**；其他普冉系列按同一结构扩展。当前系列源码入口是 [`knowledge/mcu/puya/py32f072e/module.json`](../../../../knowledge/mcu/puya/py32f072e/module.json)，四个料号和封装在该文件登记；工程模板入口是 [`vendors/puya/project-generate/template.json`](../../../../vendors/puya/project-generate/template.json)，模板默认覆盖普冉所有系列，当前 `supports[]` 是已发布组合清单。

## 资料与构建输入

构建使用显式路径，不读取仓外默认目录：

- `--sources-root`：包含 `manifest.json` 的 PY32F072E 整理资料根。应包含数据手册、参考手册、SDK `1.1.2`、检索片段、`system/core.json` 和 `v3/coverage.json`。原件和 SDK 留在 Git 忽略目录或外部目录。
- `--template-root`：V3 模板源码根，必须存在 `v3/chip/PY32F072E/ide.cjs` 以及 `v3/ips/...` 的 UI 定义。不要在发布归档中复制该源码。

```powershell
$sources = '<PY32F072E 已整理资料目录>'
$template = '<V3 模板源码根目录>'
pnpm knowledge:build --series mcu/puya/py32f072e --sources-root $sources --template-root $template
pnpm knowledge:verify --series mcu/puya/py32f072e
pnpm knowledge:test --series mcu/puya/py32f072e
```

`knowledge:build` 默认写入 `build/knowledge-skills/kb-mcu-puya-py32f072e/`。如果使用 `--out` 隔离输出，`knowledge:verify` 要同时传入对应的 `--skill-dir`。

## 基础包与证据

首轮至少核对：产品表、四种封装的完整引脚与复用、时钟树、NVIC、DMA、共享资源、SDK 与工程 profile。重点回归位于：

- `knowledge/mcu/puya/py32f072e/tests/`：时钟、查询、ADC/TIM 参数、复用和 V3 外设。
- `knowledge/mcu/puya/py32f072e/scripts/compare-v3.cjs`：与 V3 模板源码对账。
- `knowledge/mcu/puya/py32f072e/data/coverage.json`：覆盖范围与缺项。

发现缺项或冲突时先回查数据手册、参考手册或 SDK 原文件，再更新数据或解析脚本；不要用其他系列的知识包替代 PY32F072E 的事实。

## 工程模板

生成器、Core 和 IDE 布局在 `vendors/puya/project-generate/`。模板必须继续满足 `project-generate/1` 的 `plan → create → verify` 协议，保留 `planHash`、许可、来源和测试。先运行：

```powershell
pnpm generator:test
```

工程模板只交付 `template.json` 的 `supports[]` 所列组合；模板默认面向普冉所有系列，新增或删除支持组合时同步 profile、生成器和回归测试。当前不把 F040E 或 F420 设为生产支持，后续其他普冉系列按同一模板登记。

## 打包、复核与发布

```powershell
# 首次发布：基础版本
pnpm assets:pack
pnpm assets:publish --dry-run --release-base-url <HTTPS 发布根地址>

# 同一基础版本内容更新
pnpm assets:rev
pnpm assets:pack
pnpm assets:publish --platform github --repository <owner/repo>
```

打包前用 `pnpm review:serve` 复核候选批次；维护者确认后，按 [`publish-mcu-knowledge`](../../publish-mcu-knowledge/SKILL.md) 完成归档校验、目录条目和发布。检查 `vendor-catalog.json`、`release/preflight/preflight-summary.json` 以及两类 7z 的 SHA-256。

## 交付边界

知识包和工程模板是两个独立归档，都必须带 Studio 可加载的 `SKILL.md` 和清单。Studio 打开本仓后需要按工作区外 `project-resource-grants.json` 授权根规则、标准制作 Skill 入口和本指南；授权摘要变化后重新登记。真实编译和实板结果单独记录，不以静态生成回执替代。
