# USB_DEVICE 设备类

`USB_DEVICE` 管对主机呈现的功能。用 `parameters(instance=USB_DEVICE)` 查设备类和适用参数。当前 SDK 1.1.2 的设备栈是 CherryUSB，源码在 `Middlewares/Third_Party/CherryUSB/`。

| 需求 | 首选 SDK 例程 |
| --- | --- |
| CDC ACM 虚拟串口 | `USBD_Virtual_COM_Port` |
| HID 键盘、鼠标 | `USBD_Keyboard`、`USBD_JoyStickMouse` |
| MSC 片内 Flash、外接 SPI Flash | `USBD_USBFlashDisk`、`USBD_USBExtFlashDisk` |
| USB Audio、远程唤醒 | `USBD_Audio`、`USBD_LpmRemoteWakeup` |

例程目录相对于 SDK 根为 `Projects/PY32F072E-STK/Applications/USB_Device/`。已有设备栈时，先确认工程的端口、类、描述符与构建目标。

1. 用 `USB` 实例查 `pins`、`rcc`、`nvic`，核对板上 DP/DM、USB 48 MHz 时钟和向量。收到 `sourceConflict` 时，按参考手册与当前工程 SDK 核对实际时钟路径。
2. 按所选例程的工程文件核对 CherryUSB 核心、`port/usb_dc_py32.c`、设备类、配置头和 include。CDC ACM 例程的 `Src/usbd_cdc_if.c` 包含描述符、接口、端点和回调。VID/PID 使用产品实际分配值。
3. 保留启动文件的 `USB_IRQHandler`，由它调用设备栈的 `USBD_IRQHandler()`。MSC 还需核对存储介质、扇区尺寸和读写回调，外接 SPI Flash 要检查 SPI 与片选归属。
4. 按当前目标编译，连接主机验证枚举和所选设备功能。CDC ACM 验证收发，HID 验证报告，MSC 用目标介质验证读写。

[USB 硬件指南](../../ips/USB/README.md)
