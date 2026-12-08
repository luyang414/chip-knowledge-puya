# 普冉 MCU 工程约定

本文件适用于本模板生成的工程。接入外设时，用 `read_skill(name="firmware-workflow", path="references/peripheral-integration.md")` 读取通用流程。外设参数、引脚复用和 SDK 用法按当前工程、板级资料和绑定的系列知识包查阅。

## 接入外设

1. **先核对现状。** 查实际构建目标、HAL 或 LL、`main.c` 和 `rcc.c`。确认受影响的外设工作时钟，沿用已有设置，并在写入前确认仍未定的引脚、参数、中断和 DMA。
2. **按现有职责增量接入。** 同类实例共用 `Core/SRC/<ip>.c` 和 `Core/INC/<ip>.h`，每个独立实例使用 `Studio_<实例>_Init()`，例如 `Studio_TIM1_Init()`、`Studio_TIM6_Init()`。只有一个定时器时也保留实例号。头文件声明、源码定义和 `main.c` 的调用使用同一名称，实例专属的公开接口也带实例名，例如 `Studio_TIM1_SetDutyPercent()`。沿用 `rcc.c`、`gpio.c`、时基和共享 IRQ 分派。有公共 DMA 初始化时，安排在依赖它的实例之前。
3. **验证当前目标。** 将实际用到的源码和驱动登记到该目标，核对 include、宏和文件启用状态。按任务范围构建并报告验证结果。Hook 提示无法判定时，按当前目标的宏和 SDK 复核。

## HAL 与 LL 的回调归属

- HAL 工程的外设专用 `MspInit`、`MspDeInit` 与对应初始化入口放在同一个模块源文件。例如 `HAL_UART_MspInit` 在 `usart.c`，`HAL_TIM_PWM_MspInit` 在 `tim.c`。全局 `HAL_MspInit` 由公共 MSP 文件负责。
- 当前目标中每个 HAL MSP 回调符号保留一个有效定义，按句柄的 `Instance` 分派。两个实例都使用 PWM 时，在同一个 `HAL_TIM_PWM_MspInit` 中分别处理两个实例的时钟、GPIO 及实际用到的 NVIC、DMA。反初始化只释放该实例拥有的资源，共享资源保留到最后一个使用者退出。
- 不同 TIM 模式的回调不同。逐个核对 SDK 的调用链，例如 `Studio_TIM1_Init → HAL_TIM_PWM_Init → HAL_TIM_PWM_MspInit → TIM1`，`Studio_TIM6_Init → HAL_TIM_Base_Init → HAL_TIM_Base_MspInit → TIM6`。同一实例组合多种模式时，还要核对句柄状态和已注册的回调，确保首次初始化已配置所需资源。
- 纯 LL 工程由各实例的初始化函数配置所需资源。

## Makefile 工程

- 在工程根目录用 GNU Make 和 Arm GNU Toolchain 运行 `make all`。Windows 上可使用 PuyaSDE 的 GNU Make 和 `arm-none-eabi-*` 工具。构建产物在 `build/`，用 `.hex` 烧录，用 `.elf` 查看符号或调试。`TARGET` 是构建产物的文件名，可能与显示的工程名称不同。
- 将新增源码和驱动添加到 `C_SOURCES`，需要时更新 `C_INCLUDES` 和 `C_DEFS`。汇编源走 `ASM_SOURCES`，内存和向量配置由选中的链接脚本和启动文件提供。`OBJECTS` 随源码清单计算。编译后核对日志中新增文件已参与构建，需要时从链接 map 核对中断处理函数和段地址。

## CMake 工程

- 在工程根目录用 CMake、Ninja 和 Arm GNU Toolchain 依次运行 `cmake --preset default`、`cmake --build --preset default`。`build/` 输出 `.elf`、`.hex` 和 `.map`。
- 在 `CMakeLists.txt` 的 `mcu_firmware` 目标下登记新增源文件、头文件目录和宏。修改启动文件或链接脚本后重新构建，并从 map 核对生效的内存布局。

## IAR 工程

- 使用 IAR Embedded Workbench for Arm 打开 `EWARM/` 里的 `.eww`，或在 `EWARM/` 运行 `IarBuild <工程名>.ewp -build Debug`。`Debug/Exe/` 保存 `.out` 和 `.hex`，`Debug/List/` 保存 `.map`。
- 将新增源码放到 `.ewp` 的对应分组，核对 `Debug` 配置下的 `CCIncludePath2`、`CCDefines` 和 `IlinkIcfFile`。保留按料号生成的 `.icf` 与启动文件。
