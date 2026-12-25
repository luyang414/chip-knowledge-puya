# PY32F415 新建工程输入

- 本包的 `target.parts` 列出完整料号，封装和启动配置查 `references/knowledge/project/profiles/PY32F415.json` 的 `parts`。
- 包内 SDK 是 `PY32F415_Firmware_V0.5.1`。MDK-ARM 组合使用 SDK 随附的 `Puya.PY32F4xx_DFP.1.0.13`。
- 当前工程 profile 只登记 MDK-ARM 启动与链接输入；其他工具链以「新建工程」提供的可用组合为准。
- 工程的设备宏、时钟和驱动依赖从实际构建目标及初始化代码核对。

会话中的创建步骤见 `firmware-workflow` 的 `references/project-create.md`。
