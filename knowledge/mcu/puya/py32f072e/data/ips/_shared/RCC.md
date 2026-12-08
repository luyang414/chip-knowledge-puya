# PY32F072E RCC 与工程时钟

[时钟树数据](../../clock.json)定义节点、分频、频率约束和消费路径。用 `rcc` 查询实例的门控和工作时钟。只查门控和结构路径时，传 `includeFrequency: false` 并省略 `clock`。完整请求和回执见包内 `references/query-contract.md`。

## 提供工程时钟

在工程根目录的 `mcustudio.json` 中记录实际选值。键为节点 ID，档位用对应的 `options[].value`，可配置的源频率用 Hz 数值。桌面时钟图和绑定查询共用该配置。缺少选值时，依赖该输入的频率显示为未知。

```json
{
  "clock": {
    "format": "mcu-clock-config/1",
    "part": "PY32F072R1BT7-E",
    "packageName": "LQFP64",
    "values": {
      "HSI_SRC": 24000000,
      "SYSCLK_SEL": "HSISYS",
      "AHB_DIV": "div4",
      "APB_DIV": "div1",
      "ADC_DIV": "div2"
    }
  }
}
```

| 外设 | 工作时钟 | 上例 |
| --- | --- | --- |
| USART、SPI、I2C | `PCLK_CLK` | 6 MHz |
| TIM | `TIM_PCLK_CLK` | 6 MHz |
| ADC1 | `ADC_CLK` | 3 MHz |

## 初始化与门控

在工程已有的 `SystemClock_Config` 中配置振荡器、系统时钟和总线分频，按目标 SDK 核对 Flash 等待周期与独立外设时钟。门控在 MSP 或工程初始化中启用。USART、ADC、SPI、I2C、TIM 可用 `rcc` 查询，也可查[型号实例与门控](../../devices/PY32F072R1BT7-E/ips.json)。GPIO、DMA、SYSCFG 的门控分别见 SDK `py32f072e_hal_rcc.h` 中的 `IOPENR`、`AHBENR`、`APBENR2` 使能宏。

`HAL_RCC_GetPCLK1Freq()` 根据 HCLK 和 RCC 分频寄存器推算 PCLK。外部测得的频率可按查询协议作为单次查询输入。

## USB 48 MHz

| 组合 | 出处 | 校验结果 |
| --- | --- | --- |
| HSI 16 MHz ×3 | 参考手册 V0.2 §8.1.5「PLL」 | `usb-rm`，已确认 |
| HSI 24 MHz ×2 | SDK V1.1.2 `USBD_Virtual_COM_Port/Src/main.c` 的 `SystemClock_Config` | `usb-sdk`，频率可计算，显示来源冲突 |

完整拓扑见参考手册 V0.2 图 8-1。Flash 等待周期查手册 §4.7.1 和 SDK 的 `HAL_RCC_ClockConfig` 实现。
