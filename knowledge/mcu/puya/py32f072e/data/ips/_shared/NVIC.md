# NVIC 中断配置与工程接入

NVIC 负责中断使能、优先级和中断服务函数入口。它解决“这个中断是否被 CPU 响应、以什么优先级响应”，不等于外设本身的开关；外设是否工作由对应外设初始化和门控决定。

## 1. 查询

- 按外设实例查：`query.cjs` 的 `action=nvic`，传 `instance`。返回该实例关联的 `IRQn`、共享实例列表。
- 按 DMA 通道查：`action=nvic`，传 `channel`。返回通道所属的 DMA 中断向量和通道映射。
- 查询结果只说明芯片层面的向量归属；工程是否已启用、是否已有 handler，需要读工程源码确认。

## 2. 配置模型

| 配置项 | 含义 | 注意 |
| --- | --- | --- |
| `IRQn` | 中断向量名，如 `USART1_IRQn`、`USART3_4_IRQn` | 启动文件中的 handler 名由它派生 |
| `Enable` | 是否在生成/接入代码中使能该中断 | 不勾选就不会进入任何处理 |
| `Priority` | 抢占优先级 | 数值越小优先级越高 |
| `Subpriority` | 子优先级 | 仅在优先级分组把低位分给子优先级时有效 |
| `PriorityGroup` | 抢占/子优先级的位数分配 | 由内核优先级位宽决定，不能超过芯片支持位数 |

同一物理向量可能被多个实例共用，例如 `USART3_4_IRQn` 同时服务 USART3 和 USART4，DMA 通道也可能共用 `DMA1_Channel2_3_IRQn`。共享向量只能有一个 handler，handler 内要按实际启用的来源分发，不能为每个实例各写一个同名函数。

## 3. 代码接入

1. 先在工程启动文件或现有 `*_it.c` 中确认向量名和已有 handler，不能重复定义。
2. 在对应外设初始化或 MSP 中使能外设时钟，再配置 NVIC。HAL 使用 `HAL_NVIC_SetPriority(IRQn, preempt, sub)` 和 `HAL_NVIC_EnableIRQ(IRQn)`；LL 使用 `NVIC_SetPriority`/`NVIC_EnableIRQ`，ARMv8-M 还要按分组编码。
3. 在 handler 中调用 SDK 提供的外设中断处理函数，例如 USART 用 `HAL_UART_IRQHandler(&huart)`，DMA 用 `HAL_DMA_IRQHandler(&hdma)`；共享向量按已启用的实例/通道逐个转发。
4. 中断服务函数中只做短处理和标志/缓冲区交接，业务逻辑放回主循环或任务；注意 volatile 缓冲区、完成回调和错误回调。
5. 如果工程使用 RTOS，先确认 SysTick/PendSV/SVC 等内核异常的归属，避免与启动文件或 RTOS 端口文件重复定义。

## 4. 检查清单

- [ ] 向量名与启动文件、工程实际 SDK 一致。
- [ ] 共享向量只定义一次，并覆盖实际启用的所有来源。
- [ ] 抢占/子优先级不超过芯片支持的位数，符合工程统一策略。
- [ ] 外设门控和中断使能顺序正确：先开时钟，再配外设，再开 NVIC。
- [ ] 中断处理函数与 `IRQn` 拼写一致，已在 ELF/map 或启动文件中确认链接。
- [ ] 未启用中断的外设不会误进入 handler；错误和完成回调均已接入。
