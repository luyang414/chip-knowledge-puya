# I2S1 / I2S2

先定主/从和收/发，核对 CK、WS、SD。主模式可按配置选择 MCK，且与 SPI1/2 分别共用硬件。音频实际频率须结合工程时钟和 SDK 分频计算。

SDK 1.1.2 的例程相对于 `Projects/PY32F072E-STK/`。从 `Example/I2S/I2S_TwoBoard_CommunicationMaster_Polling` 对照启动和格式。使用 DMA 时核对本实例的请求与方向，并检查对应 SPI 共用中断。
