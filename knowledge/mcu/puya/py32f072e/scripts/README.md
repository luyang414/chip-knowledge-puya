# PY32F072E 知识包维护

从仓库根目录构建、校验和复验。

```powershell
$sources = '<PY32F072E 已整理资料目录>'
$template = '<模板仓目录>'
pnpm knowledge:build --series mcu/puya/py32f072e --sources-root $sources --template-root $template
pnpm knowledge:verify --series mcu/puya/py32f072e
pnpm knowledge:test --series mcu/puya/py32f072e
```

- 资料入口使用包含 `manifest.json`、原始 PDF、SDK、检索片段和 `system/core.json` 的已整理资料目录。构建从系列 `data/` 复制暂存数据，再在暂存目录运行导出。
- `bundle-skill.cjs` 组装系列 Skill、查询脚本、结构化数据及原始厂商资料。发布清单记录文件摘要及资源版本。
- 通用查询运行时位于 `tools/query/query.cjs`。新增系列沿用查询协议，并为对应料号、封装和资源差异补测试。

[系列包与查询示例](../README.md) · [知识库设计](../../../../../docs/mcu-studio/knowledge/知识库设计.md)
