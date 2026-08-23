# Agent Note：输入框的 Plan 进入按钮

Status: implemented

[English](2026-08-23-plan-mode-entry-button.md) | 中文

## 问题

[`@deepseek-ai/dsh-client-ui-plan`](../../../../packages/client/ui-plan/README.zh.md) 的 `PlanChip` 此前只在 plan mode 是当前有效目标时才占据 `conversation.input.plan` 位点，渲染出警示色的"Plan ×"状态按钮，否则什么都不渲染。该包自己的 README 把这一点记录为一项已知限制（"this package renders no inactive plan control"，本包不渲染未激活状态下的 plan 控件）：想进入 plan mode 只能输入 `/plan`，或者在输入框的 `+` 命令菜单中找到它，用户因此反馈 plan mode 在界面上形同不存在。

## 决策

`PlanChip` 现在根据折叠后的有效目标（`pending ? !active : active`，仍是 Host 计算出的值，而非客户端乐观状态）二选一渲染：未激活时渲染中性的"Plan"进入按钮，派发 `/plan`；激活时渲染既有的警示色"Plan ×"状态按钮，派发 `/plan off`；两者永远不会同时出现。两个方向都经由同一条 `ctx.remote.commands.execute(sessionId, <command>, [])` 路径执行，并共享同一套 busy/error 状态循环——`PlanChipProps` 原本局部的 `leaving` 状态被重命名为 `busy`，原来写死的 `off()` 处理函数被通用的 `run(action)` 辅助函数取代；这是安全的，因为同一时刻只会挂载其中一个按钮，二者之间不需要互相防范正在进行中的请求。

浏览器半侧的 `PlanChipInjected` 新增了 `enterPlanMode: () => Promise<string | null>`，其实现位于 `packages/client/ui-plan/src/client/index.ts`，与既有的 `exitPlanMode` 并列，形态与错误映射方式（"未匹配到命令" / RPC 错误 / 成功时返回 null）保持对称。进入按钮的无障碍文案复用了 `chip.off.aria` / `chip.off.title` 这两个本地化 key——它们此前已存在于 `en` 与 `zh` 两个语言包中却未被使用，这次是原样复用，而不是新增 key。

与语言无关的行为继续保持与语言无关：进入按钮的可见文案在所有语言环境下都是设计定死的字面量"Plan"，与既有状态按钮自身的"Plan"文案一致；两个按钮的失败文案也都保持英文，符合本包既有的"错误提示不本地化"策略。

## 已考虑的替代方案

**为进入按钮的 aria/title 文案新增独立的本地化 key，而不是复用 `chip.off.*`。** 已否决：`chip.off.aria` / `chip.off.title` 的原文本就是"Plan mode off, press to turn on"（plan mode 已关闭，点击开启），这恰好就是进入按钮的语义，且两种语言下都已经有经过翻译、审校过的文案；再新增一组平行的 key 只会让配对校验多出一份需要保持同步的重复内容，却没有带来任何产品差异。

**让进入按钮与状态按钮各自维护独立的 busy/error 状态。** 已否决：这两个按钮在结构上互斥（有效目标由投影值二选一），因此共享一套 `busy`/`error` 更简单，也不存在状态在二者之间泄漏的风险。

**让进入按钮走另一条传输路径（例如专门的 RPC verb），而不是复用 `/plan`。** 已否决：`/plan` 本就是模型与用户共同可见的进入 plan mode 的方式，`dsh-plan-mode` 拥有该命令、`plan/mode` 状态与 policy 章节；这枚 chip 的职责始终是"渲染投影值、发送用户本可以自己敲出来的内容"，这与既有的 `exitPlanMode` 之于 `/plan off` 的关系是一致的。

## 测试

`plan-mode-control.client.spec.tsx` 覆盖了：能力缺失时不渲染任何内容；未激活或待退出目标下渲染进入按钮；激活或待进入目标下渲染状态 chip；`/plan` 的派发与投影折叠回填；`locked` prop 对两个按钮分别生效的禁用；以及进入与退出两个方向上，准入/传输失败均会展示出来且按钮不会消失。`browser-plugin.client.spec.ts` 覆盖了 `enterPlanMode` 恰好执行一次 `/plan`，并与 `exitPlanMode` 折叠相同的准入结果。

## 影响

- 现在只要 Host 支持 plan mode，输入框就始终显示一个 Plan 控件（此前只在激活时才显示），这正是本次修复想要达到的效果——此前找不到 `/plan` 的用户现在有了一个常驻入口。
- `packages/client/ui-plan/README.md` 的 Known Limitations 一节不再列出"未激活时缺少控件"这一条；其余仍保留的限制（guidance 而非 sandbox、整段输入框交互期间位点归属他处）与本次改动无关，保持原样。
- 复用 `chip.off.*` 意味着这两个 key 现在服务于两个调用点；未来任何一个按钮的无障碍文案改动都需要同时考虑另一个，因为配对校验并不知道它们是按约定共享，而不是同名巧合。
