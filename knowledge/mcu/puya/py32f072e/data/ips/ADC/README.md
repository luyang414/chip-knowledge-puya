# ADC 接入补充

本页只写 ADC 会改变实现决策的内容；参数、通道、看门狗、引脚、时钟和覆盖用查询结果，系列代码接入用本 Skill 的名称和 `read_skill.path: "references/code-integration.md"` 读取。

## 当前范围

覆盖 ADC1 规则组单通道软件触发采样和规则组模拟看门狗，外部通道按封装提供 `IN0–IN9` 或 `IN0–IN15`。注入组、注入看门狗、多 rank 扫描、连续/间断转换、外部触发和内部通道未覆盖。

## 配置要点

- `INx` 是查询中的布尔通道选项，当前单通道场景只选一个；`pins` 会把选中的 `INx` 映射为 `ADC1_INx` 并返回实际模拟脚。封装缺脚由 `removedParameters` 和 `pins` 共同裁剪。
- `VrefBuffer` 选择 VCCA 或内部参考电压；`HAL_ADC_ConfigVrefBuf` 的参数名和可用档位按工程 SDK 头文件确认。
- 校准是必要步骤，调用 `HAL_ADCEx_Calibration_Start` 并检查返回值；转换启动和读取方式由应用层决定。
- 规则组看门狗只能监视实际规则序列中的通道；单通道模式指向当前 `INx`，全部规则通道模式不指定单通道。`HighThreshold` 必须不小于 `LowThreshold`。
- ADC 的 `ADC_CLK` 由 `PCLK / ADCDIV` 得到，具体分频和上限按 `rcc` 查询结果及工程实际 VCCA 核对。
- ADC1 规则组单通道用 `calculate` 的 `adc.conversion_time` 换算采样窗口和总转换时间。给定板级要求的最短采样时间时，可以由计算选择满足要求的 SDK 档位。

## 易错点

- 不要把 `INx` 当成 GPIO 复用名；实际 pin、脚号和 AF 以 `pins` 回执为准。
- 不要用 `PCLK` 直接计算采样时间，先用 `ADC_CLK`。
- 单通道切片不能打开扫描或把 `NbrOfConversion` 配成大于 1。
- 校准失败、Vref Buffer 配置失败或 ADC 时钟超限应进入工程错误处理，不继续启动转换。
- ADC 输入脚与 COMP/OPA 等模拟功能可能共享焊盘，按 `pins` 的 `shareGroup` 和工程占用核对。
