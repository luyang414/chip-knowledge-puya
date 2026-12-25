# 普冉 MCU 知识仓

- `vendor.json` 登记当前厂商和仓内工具接口。使用 `inputs/raw/` 或用户指定的原厂资料目录，通过 `--sources-root` 读取并按版本登记。解析与构建入口由本仓维护。
- 从登记的原厂资料运行 `knowledge:prepare`，用本仓数据和脚本构建、复核与归档。其他仓库的源码、缓存和派生产物只用于交叉验证。新增系列复用 `tools/` 下的公共入口，修改公共入口时复验现有系列。
- 制作系列知识包、补充外设专项或制作固件工程模板前，先读[厂商制作 Skill](.agents/skills/produce-mcu-knowledge/SKILL.md)。当前 PY32F072E 的具体入口见[普冉制作指南](.agents/skills/produce-mcu-knowledge/references/puya.md)；新增普冉系列从[系列骨架](templates/series/)登记。从[厂商制作指南](docs/vendor-production.md)进入仓内工具。
- 首轮以系列为单位完成共用知识，包含所有料号、所有封装的引脚与复用、完整时钟树、共享资源和 SDK/profile。基础包确认后再按需补充外设专项。
- 保留原厂命名、资料版本和可回查的页码、表号或源码位置。缺项和冲突按原件补证。
- 在本仓复核候选并按交付格式打包。知识包和固件工程模板分别维护和发布。每份交付归档都要带 Studio 可加载的 Skill 入口。
