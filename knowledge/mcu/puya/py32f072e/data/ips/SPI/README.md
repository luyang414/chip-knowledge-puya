# SPI1 / SPI2

结构化查询覆盖基础主机模式。用 `parameters` 核对帧宽、CPOL/CPHA 与分频，用 `pins` 核对 SCK、MOSI、MISO 及所选 NSS 信号。软件片选由工程控制 GPIO，硬件 NSS 需要明确输出或输入模式。

SDK 1.1.2 的例程相对于 `Projects/PY32F072E-STK/`。`Example/SPI/SPI_TwoBoards_FullDuplexMaster_Polling` 可作为主机基线。中断、DMA 和从机方案分别打开同目录的对应例程，核对当前工程的 `SPI_InitTypeDef`、请求映射与收发完成条件。I2S1/2 与 SPI1/2 分别共用硬件，先核对工程占用。
