# DMA 请求选择与工程接入

DMA 负责在外设和内存之间搬运数据，配置的核心不是“随便选一个通道”，而是先确定外设请求、方向、通道映射，再核对通道占用和中断归属。

## 1. 查询

- `query.cjs` 的 `action=dma`，传 `instance` 和 `direction`（`RX`/`TX`），返回原厂请求名、候选通道和 SDK 映射。
- 传 `channel` 时检查该通道是否属于当前请求；传 `occupiedChannels` 时检查是否与工程占用冲突。
- 再按通道查 `action=nvic`，确认 DMA 通道对应的向量和共享关系。

## 2. 配置模型

| 配置项 | 含义 | 注意 |
| --- | --- | --- |
| `Request` | 外设 DMA 请求线，如 `USART2_RD`、`USART2_WR` | 由芯片固定映射决定，不能任意指定 |
| `Channel` | DMA 控制器通道 | 与请求、方向和工程占用绑定 |
| `Direction` | `Periph To Memory` 或 `Memory To Periph` | 收发方向不能混用 |
| `PeriphInc` / `MemInc` | 外设/内存地址是否递增 | 外设寄存器通常固定，内存缓冲区通常递增 |
| `PeriphDataAlignment` / `MemDataAlignment` | 数据宽度 | 必须与外设数据寄存器和缓冲区元素宽度匹配 |
| `Mode` | Normal、Finite Circular、Infinite Circular | 决定传输完成后的行为 |
| `Priority` | 通道优先级 | 与其它 DMA 通道竞争时使用 |

外设的 DMA 请求映射通常在外设 MSP 或初始化中完成，HAL 用 `HAL_DMA_ChannelMap` 指定请求，再用 `__HAL_LINKDMA` 把通道句柄关联到外设句柄；LL 使用对应的 `LL_SYSCFG_DMA_MAP_*` 或等价请求选择函数。先完成映射，再启动传输。

内存到内存搬运不经过外设请求线，单独占用通道；`Mode=Normal` 搬完一轮停止，循环模式需要设置块长度和重装选项。只为真正需要的搬运建行，通道不能重复占用。

## 3. 代码接入

### HAL

1. 打开 DMA 控制器时钟；按目标工程结构创建 `DMA_HandleTypeDef`。
2. 填 `Instance`、`Init.Direction`、`Init.PeriphInc`、`Init.MemInc`、`Init.PeriphDataAlignment`、`Init.MemDataAlignment`、`Init.Mode`、`Init.Priority`。
3. 调用目标 SDK 的 DMA 通道映射函数，再 `HAL_DMA_Init(&hdma)`；需要和外设关联时用 `__HAL_LINKDMA` 绑定 `hdmatx`/`hdmarx`。
4. 在 DMA 通道的 IRQ 中调用 `HAL_DMA_IRQHandler`；共享通道向量中逐个处理已启用的通道。
5. 启动传输前保持句柄和缓冲区有效，完成/错误回调中处理业务状态。

### LL

1. 打开 DMA 控制器时钟。
2. 用 `LL_DMA_SetDataTransferDirection`、`LL_DMA_SetPeriphIncMode`、`LL_DMA_SetMemoryIncMode`、`LL_DMA_SetPeriphSize`、`LL_DMA_SetMemorySize`、`LL_DMA_SetMode`、`LL_DMA_SetChannelPriorityLevel` 配置通道。
3. 用请求映射函数把外设请求线接到通道；按工程需要设置 NVIC 优先级并使能向量。
4. 启动传输后检查完成/错误标志，处理共享中断。

## 4. 检查清单

- [ ] 请求名、方向、通道组合来自查询结果，不是凭经验猜的。
- [ ] 通道未被其它外设或内存搬运占用；共享通道的 IRQ 只定义一次。
- [ ] 数据宽度、地址递增方向与外设寄存器和缓冲区一致。
- [ ] HAL 的 `HAL_DMA_ChannelMap` 在 `HAL_DMA_Init` 前执行，`__HAL_LINKDMA` 关联正确。
- [ ] DMA 时钟和请求映射所需时钟（如 SYSCFG）已开启。
- [ ] 传输完成/半完成/错误回调已接入，缓冲区在传输期间保持有效。
- [ ] 构建后在 ELF/map 中确认 DMA handler 和句柄已链接。
