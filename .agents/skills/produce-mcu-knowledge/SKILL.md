---
name: produce-mcu-knowledge
description: 当用户要在厂商仓制作 MCU 系列基础知识包、补充外设专项、复核和发布候选，或制作配套固件工程模板时使用。
---

# 制作 MCU 系列知识包与固件工程模板

从厂商仓根目录开始。读 `vendor.json`、`docs/vendor-production.md` 和目标系列的 `module.json`。用登记的相对路径与用户给出的原件目录定位资料。本仓当前先读[普冉制作指南](references/puya.md)，确认 PY32F072E 的构建输入、生成器和归档命令；新增普冉系列按[系列基础包](references/series-foundation.md)建立登记。

| 用户要做什么 | 读取 |
| --- | --- |
| 制作或构建本仓的 PY32F072E 知识包与工程模板 | [普冉制作指南](references/puya.md) |
| 用手册和 SDK 首次制作一个系列，或补齐系列通用事实 | [系列基础包](references/series-foundation.md)，一次建立六项任务 |
| 制作或补齐系列时钟树、门控和 RCC 查询 | [系列时钟 Skill](../produce-mcu-clock/SKILL.md) |
| 给已出包的系列补充一个外设或中间件 | [外设专项 Skill](../produce-mcu-peripheral/SKILL.md)，从已验收的基础包开始 |
| 做一个可用的固件工程模板 | [固件工程模板](references/project-template.md)，从一个真实支持组合开始 |

开始或恢复任务时，检查已有登记、解析器和最近一次运行目录。向用户报告目标、当前步骤、待确认的出处或缺少的入口。用实际文件摘要确认可以复用哪些产物。读取参考中的前置条件，再运行该路线的命令。

从 `sources.json` 登记的原厂资料运行 `knowledge:prepare`，构建和归档使用本仓维护的数据、解析和校验工具。其他仓库用于交叉验证。脚位、复用或其他资源的表达不同，就修改仓内解析、转换和校验脚本并补回归。用实际归档验证 Studio 所需的 Skill 入口和已声明查询。具体改动位置见[厂商适配](references/series-foundation.md#厂商适配)。

复核和发布在本仓完成。由维护者核对原件与批次，记录其实际意见。每份发布归档都要能独立验证清单、`SKILL.md` 和引用。交付回执分别记录仓内校验、Studio 安装及会话读取、工程生成、原生编译和实板结果。
