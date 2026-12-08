# CTC 时钟校准

按工程需求在外部同步、LSE 或 USB SOF 中确定同步源，并对照参考手册及 SDK 的 CTC 配置。用外部 GPIO 同步时查询 `SYNC` 引脚。校准值、误差限制和同步源是否有效须结合参考手册和实际工程。

SDK 1.1.2 的例程相对于 `Projects/PY32F072E-STK/`。从 `Example/CTC/CTC_Autotrim` 核对初始化顺序。`RCC_CTC_IRQn` 与 RCC 共用，检查工程现有分派。
