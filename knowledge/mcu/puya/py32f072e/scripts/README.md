# PY32F072E 知识包维护

从仓库根目录构建、校验和复验。

```powershell
$raw = '<PY32F072E 原厂资料目录>'
$sources = 'build/sources/py32f072e'
pnpm knowledge:prepare --series mcu/puya/py32f072e --sources-root $raw --out $sources
pnpm knowledge:build --series mcu/puya/py32f072e --sources-root $sources
pnpm knowledge:verify --series mcu/puya/py32f072e
pnpm knowledge:test --series mcu/puya/py32f072e
```

- 准备入口从登记的原始 PDF 和 SDK 生成整理资料目录。构建使用本目录上一级的 `data/` 和整理资料目录。[compare-v3.cjs](../tests/compare-v3.cjs) 与导出脚本用于将外部 V3 数据写入独立目录作交叉验证。
- 共用归档入口 `tools/build/lib/bundle-skill.cjs` 组装系列 Skill、查询脚本、结构化数据及原始厂商资料。发布清单记录文件摘要及资源版本。
- 通用查询运行时位于 `tools/query/query.cjs`。新增系列沿用查询协议，并为对应料号、封装和资源差异补测试。

[系列包与查询示例](../README.md) · [厂商制作指南](../../../../../docs/vendor-production.md)
