# 手册与 SDK

在 MCU Studio 会话中，使用当前快照下的 `knowledge://kb-mcu-puya-py32f072e` 路径。Host 检查文档授权、版本及实际文件哈希。手册和 SDK 原件适用厂商随附条款。来源版本和分发标记见包根 `manifest.json`。

## 手册

用 `search_files` 在手册片段内匹配字面文本。

```json
{"path":"knowledge://kb-mcu-puya-py32f072e/manual","pattern":"USART1EN","limit":5}
```

用 `read_file` 读取命中路径，`offset` 从 1 开始。回执同时提供片段来源和后续读取位置。当前资料按片段定位。

```json
{"path":"knowledge://kb-mcu-puya-py32f072e/manual/ad88a10d91b12c71.md","offset":1,"limit":20}
```

## SDK

用 `find_files` 按 glob 找文件，用 `search_files` 按字面文本找符号，再用 `read_file` 读取命中行。

```json
{"path":"knowledge://kb-mcu-puya-py32f072e/sdk","pattern":"RCC_APBENR2_USART1EN","glob":"**/*.h","limit":5}
```

| SDK 目录 | 查阅内容 |
| --- | --- |
| `Drivers/PY32F072E_HAL_Driver/Inc/` | HAL/LL 头文件、句柄、宏和声明 |
| `Drivers/PY32F072E_HAL_Driver/Src/` | HAL/LL 实现 |
| `Drivers/CMSIS/` | 内核、启动和系统文件 |
| `Projects/PY32F072E-STK/Example/` | HAL 外设例程 |
| `Projects/PY32F072E-STK/Example_LL/` | LL 外设例程 |
| `Projects/PY32F072E-STK/Applications/USB_Device/` | CherryUSB 设备类例程 |
| `Projects/PY32F072E-STK/Applications/FreeRTOS/` | FreeRTOS 例程 |

包内 SDK 版本为 `1.1.2`。工程使用其他 SDK 版本时，以工程自身头文件为准，包内源码用于版本对照。

## 从查询结果打开证据

结果中的 `chunk_id` 对应 `/manual/<chunk_id>.md`，`sdk_path` 对应 `/sdk/<sdk_path>`，附带的 `line` 传给 `read_file` 的 `offset`。仅有章节定位时可以从 `search_files` 查找片段。`evidence_status: "missing"` 表示缺少可打开的映射，可单独核对来源并记录差异。结构化回执、手册和 SDK 出现冲突时，列出各自的版本、符号或章节及适用条件。先核对实际料号和工作方式，只有会改变本次工程方案的差异才需要补充依据或让用户选择。
