# COMP 专项

- 实例：`COMP1`、`COMP2`、`COMP3`
- 资料：参考手册 V0.5 第 16 章；SDK `py32f415_hal_comp.h`；例程 `Projects/PY32F415-STK/Example/COMP/`
- 时钟：`COMPx_SEL`（`PCLK2` 或 `LSI`）；门控 `RCC_APBENR4.COMPEN`（三个实例共用）
- 中断：`COMP1_IRQn`、`COMP2_IRQn`、`COMP3_IRQn`（经 EXTI 17/18/19）

## 参数（profile `6.0/COMPn`）

`InputPlus`、`InputMinus`、`ExternalOutput`、`PowerMode`、`TriggerMode`、`HysteresisLevel`、`OutputPolarity`、`DigitalFilter`、`TimAndExtiOutSel`、`BlankingSource`。

## 要点

- 正/负输入都来自固定引脚或内部 DAC/OPA 输出；先按 `pins` 核对 pad，再选输入。
- 负输入为 `disable` 时映射 INN0，比较器不会按预期生成，必须选真实负输入。
- `BlankingSource` 可选 TIM1/TIM2/TIM3/TIM8 的 OC 事件。
- 输出可作为 TIM 断路输入、LPTIM 触发等；`ExternalOutput` 才占外部引脚。

## 缺口

- `InputPlus` 选项的禁用条件由其它实例状态决定，查询未建模。
- 未做行为级或模拟特性验证。
