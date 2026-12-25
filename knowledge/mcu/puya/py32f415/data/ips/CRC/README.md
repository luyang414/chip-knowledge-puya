# CRC 专项

- 实例：`CRC`
- 资料：参考手册 V0.5 第 7 章；SDK `py32f415_hal_crc.h`；例程 `Projects/PY32F415-STK/Example/CRC/CRC_CalculateCheckValue`
- 时钟：`HCLK`；门控 `RCC_AHBENR1.CRCEN`；无中断、无 DMA

## 参数（profile `1.0`）

`Activated`。

## 要点

- F415 的 CRC HAL 只提供 `HAL_CRC_Init`、`HAL_CRC_Accumulate`、`HAL_CRC_Calculate` 等接口，没有多项式/初值/输入输出反转的句柄字段；这些配置由寄存器直接决定。
- 例程演示计算校验值，接入时按工程的数据宽度和字节序核对。

## 缺口

- 模板 `define.cjs` 仍保留其它系列的 CRC 映射，但 F415 CRC UI 未使用，因此没有导出。
- 未做校验值比对测试。
