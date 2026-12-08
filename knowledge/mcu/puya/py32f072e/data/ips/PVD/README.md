# PVD 电压检测

用 `Source` 区分供电阈值 `VCC` 与外部 `PB7` 输入。阈值 `Level` 属于 VCC 模式。外部输入按实际封装与板级电压核对 `PVD_IN`。

SDK 1.1.2 的例程相对于 `Projects/PY32F072E-STK/`。对照 `Example/PWR/PVD` 检查 PWR 时钟、触发方式和 `PVD_IRQn`。阈值和中断实际触发由板上电压变化验证。
