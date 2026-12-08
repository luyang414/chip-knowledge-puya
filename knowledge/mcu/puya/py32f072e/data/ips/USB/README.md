# USB Device

先查询 `DP`/`DM` 的封装候选和 `USB_IRQn`。用 `rcc` 结合工程值核对 USB 48 MHz 及校准来源，保留时钟树返回的资料差异。

要配置虚拟串口、键盘、存储等设备功能，用 `parameters(instance=USB_DEVICE)` 查选项，再读 [USB_DEVICE 专项指南](../../middleware/USB_DEVICE/README.md)。
