# 单仓独立化实施计划

日期：2026-12-25

目标：`chip-knowledge-puya` 作为唯一生产仓库，独立完成原厂资料准备、解析、知识库生成、校验、复核与发布，不依赖 `chip-knowledge-research` 或其他仓库的代码与产物。

## 现状与边界

- 代码中已无对 `chip-knowledge-research` 的引用。
- F072E：使用 `knowledge:prepare`（`prepare-sources.mjs`）整理原厂资料 + 手册切片，构建使用仓内已评审的 `data/`。因 `distribution=distributable`，完整 `--scope series` 解析流程需要维护者签名，不走本地 preview 流程。
- F415：`distribution=local_only`，使用完整 `knowledge:prepare → knowledge:parse → knowledge:build --scope series` 流程，当前为未提交工作。
- V3 模板仓仅用于 `export*.cjs` / `compare-v3.cjs` 的可选交叉验证，不在默认构建链路。
- 运行前置：Node.js ≥ 20、pnpm、Python 3、PyMuPDF `1.28.0`、openpyxl；原厂资料通过 `--sources-root`（或 `RAW_ROOT`）提供。

## 任务

- [x] 仓库卫生
  - [x] `.gitignore` 忽略 `.openidea/`、`.idea/`
  - [x] 确认 `package.json` 与 `pnpm-lock.yaml` 一致（`pnpm install --frozen-lockfile` 通过）
  - [x] 新增 `.gitattributes` 统一文本为 LF，保证 `coverage-baseline.json` 的字节摘要跨机器一致
- [x] 命令入口
  - [x] `package.json` 增加 `knowledge:parse`（指向 `tools/vendor-knowledge/prepare.mjs`）
  - [x] `package.json` 增加 `knowledge:doctor`（环境预检）
  - [x] 新增 `tools/vendor-knowledge/check-env.mjs`：检查 Node、Python、PyMuPDF、openpyxl、pnpm
- [x] 文档与可移植性
  - [x] README 写明单仓独立性、命令顺序和运行前置
  - [x] F072E / F415 README 中的本机绝对路径改为占位符
  - [x] F415 流程命令改用 `pnpm knowledge:parse`
  - [x] 文档明确 V3 模板仓仅用于可选交叉验证
- [x] 验证
  - [x] F072E：`knowledge:doctor` → `knowledge:prepare` → `knowledge:build` → `knowledge:verify` → `knowledge:test`（82 项测试通过）
  - [x] F415：`knowledge:prepare` → `knowledge:parse` → `knowledge:build` → `knowledge:verify` → `knowledge:test`（5 + 10 项测试通过）
  - [x] `pnpm generator:test`（36 项通过）、`pnpm assets:test`（14 项通过）
  - [x] 未设置 `V3_ROOT` 时上述流程可完成
- [x] 提交前整理
  - [x] 检查工作区变更，按主题整理为提交

## 实施说明

- F072E 为 `distributable` 已发布系列，保留“原厂资料整理 + 仓内已评审 `data/` 构建”的路径；其完整系列签名解析流程不作为本地独立运行的默认步骤。
- F415 为 `local_only` 系列，完整 `prepare → parse → build --scope series` preview 流程已在本仓内跑通。
- 干净 clone 验收时发现：Windows `core.autocrlf` 会把 `coverage-baseline.json` 检出为 CRLF，导致其 SHA-256 与 `coverage-plan.json` 中登记值不一致，`knowledge:parse` 无法运行。已通过 `.gitattributes` 固定 LF 解决。
- 独立运行只需要本仓 + 原厂资料目录 + Node.js/pnpm/Python 3/PyMuPDF/openpyxl，不需要 `V3_ROOT` 或 `chip-knowledge-research`。
## 验收标准

在仅包含本仓库、原厂资料目录和本机工具链（Node.js/pnpm/Python 3/PyMuPDF/openpyxl）的环境中，不设置 `V3_ROOT`、不依赖 `chip-knowledge-research`，上述命令全部通过。
