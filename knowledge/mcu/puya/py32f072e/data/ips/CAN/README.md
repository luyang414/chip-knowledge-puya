# CAN1

按工程实际 PCLK、目标位率、时间段和采样点配置。收发需要板级 CAN 收发器和正确终端，环回则按 SDK 例程的模式核对。

SDK 1.1.2 的例程相对于 `Projects/PY32F072E-STK/`。标准帧先看 `Example/CAN/CAN_BaseID_polling`，扩展帧/中断看 `Example/CAN/CAN_ExtendedID_IT`。滤波器 ID 和掩码范围随标准帧或扩展帧而变。用查询提示定位待核对字段，再按 SDK 的滤波器结构和对应帧格式例程确认。
