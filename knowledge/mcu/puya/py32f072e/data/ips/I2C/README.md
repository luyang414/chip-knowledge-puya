# I2C1 / I2C2

查询可用的 SCL/SDA、工作时钟、速率和地址模式。实际板级接入须核对开漏上拉和总线电压。`OwnAddress1` 是本机地址。向从机传输时按 SDK API 核对目标地址的参数格式。

SDK 1.1.2 的例程相对于 `Projects/PY32F072E-STK/`。从 `Example/I2C/I2C_TwoBoard_CommunicationMaster_Polling` 对照初始化及收发。若改用中断、DMA 或从机，打开对应例程并核对回调和错误处理。只有实际总线结果才能确认应答、上拉和时序。
