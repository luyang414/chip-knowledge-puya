# WWDG 窗口看门狗

沿用实际 PCLK，核对预分频、计数起点和允许刷新窗口。刷新过早和过晚都可能复位。

SDK 1.1.2 的例程相对于 `Projects/PY32F072E-STK/`。`Example/WWDG/WWDG_Window` 用于核对窗口。使用提前唤醒中断时对照 `Example/WWDG/WWDG_IT` 和 `WWDG_IRQn`。
