# GPIO 共享资源

- 端口：`GPIOA`、`GPIOB`、`GPIOC`、`GPIOD`、`GPIOY`
- 门控：`RCC_AHBENR2.GPIOxEN`（`__HAL_RCC_GPIOx_CLK_ENABLE`）
- 复用数据：`devices/<料号>/pins.json`，每个 pad 带 `signal`、`value` 和数值 `af`

## 使用顺序

1. 使能对应端口时钟。
2. 按 `pins`/`pin` 查询确定 pad 与 AF 号，配置 `MODER`、`AFR`。
3. 模拟功能（ADC、DAC、OPA、COMP、VREFBUF）把引脚设为模拟模式，不要保留数字复用。
4. 需要外部中断时，EXTI 线 `0–15` 与 GPIO 脚号一一对应（`PA0`/`PB0`…共用 EXTI0）。

## 中断

`EXTI0_IRQn`–`EXTI4_IRQn` 各自独立；`EXTI9_5_IRQn` 服务线 5–9，`EXTI15_10_IRQn` 服务线 10–15。GPIO 实例关联这些向量，具体来源需在同一条 EXTI 线的端口之间仲裁。

## 特殊引脚

- `PY0`：通过选项字节可选 `NRST`。
- `PY5`：`BOOT0`，默认数字输入下拉。
- `PB14`/`PB15`：复位后为 `SWCLK`/`SWDIO`。
- `PC13`/`PY8`：可作 `OSC_IN`/`OSC_OUT`。
- `PA4`：`VREFBUF_OUT` 使用时应外接 1 µF，且不能再作普通 IO。
