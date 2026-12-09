# Puya project-generate

普冉厂商工程模板包含生成器、Core 和 IDE 默认布局。系列 profile 声明料号、封装、内存、SDK、启动与链接文件，以及 HAL 模块依赖。`codegen.variant` 选择 `core/variants/` 下的 C 实现。只有初始化 API 或顺序有差异时才新增或扩展实现。

## 开发

```sh
node engine/cli.mjs plan   --request <json|file> --pack <template-root> --data <knowledge-data-root>
node engine/cli.mjs create --request <json|file> --pack <template-root> --data <knowledge-data-root> --expected-plan-hash <sha256:...>
node engine/cli.mjs verify --request <json|file> --pack <template-root> --data <knowledge-data-root> --expected-plan-hash <sha256:...>
node engine/cli.mjs scan   --request <json|file>
npm run generator:test
```

- `--pack` 指向厂商模板根。开发时使用本目录。`--data` 指向已构建系列知识包的 `references/knowledge`。
- `plan` 校验 SDK 与 profile，生成文件计划和 `planHash`。 `create` 只写空目录，失败时清理本次创建的文件。 `verify` 只读核对生成结果。MDK 创建后携带批准的 `expectedPlanHash` 校验时，落盘的 `.uvprojx`、`.uvoptx`、`.sct` 须与该计划生成的内容一致。
- 桌面新建工程提供 MDK-ARM、Makefile、CMake 和 IAR。模板默认覆盖普冉所有系列；当前按完整料号、封装和 HAL/LL 查询 [模板支持清单](template.json)，新增系列时补充 `supports[]` 组合。
- CMake 工程使用 CMake 3.20 或更新版本、Ninja 和 Arm GNU Toolchain。IAR 工程使用 IAR Embedded Workbench for Arm 的 `Debug` 配置。具体的命令、产物和增量接入规则见 [工程约定](ide/project/AGENTS.md)。
- 当前 F072E 的 HAL/LL Core 回归使用随测试维护的基准空工程样本；新增普冉系列沿用生成器契约并补充对应 profile 与回归。
