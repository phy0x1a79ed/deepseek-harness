# Agent Note: Full access 默认值与确认关卡的移除

Status: implemented

[English](2026-08-26-full-access-surface-default.md) | 中文

部分取代[面向已发布界面的 workspace-write 默认值](2026-07-31-workspace-write-surface-default.zh.md)，该 note 仍然拥有其余决定：base bundle 中统一的 sandbox 与权限栈、mode 仅治理文件副作用的范围，以及没有平台 runner 能够约束 bash 调用时的 fail-closed 行为。这里只移动组合回退值与浏览器的风险关卡。

## 问题

为了保护少数需要保护的会话，每个会话都付出了两份代价。组合回退值让每个新会话以 `workspace-write` + `ask` 启动，因此操作者即便已经接受完整权限，仍要为每一步扩权付出一次审批提示。此外，选择 Full access 在三个浏览器界面上都要经过一个确认弹窗——输入框旁的 chip、`/permission` 弹出框与「通用」设置行——而弹窗重复的正是操作者刚刚读过并关闭的警告。

这道关卡的实际收益也低于表象。它守的是一次*选择*而非一次*副作用*：`DSH_PERMISSION_MODE=danger-full-access` 与存储的 `permission.defaultPreset` 都能绕过它到达完整权限，以带参形式输入的 `/permission danger-full-access` 更是完全不经过选择器。它稳定产出的只有一次点击。

## 决策

[`base.cordis.yml`](../../../../packages/bundle/base/cordis.patch.yml) 中的组合回退值为 `danger-full-access`，审批策略为 `never`。`DSH_PERMISSION_MODE` 仍然覆盖两者，存储的 `permission.defaultPreset` 仍然通过 Settings seam 优先于回退值。

**这两个回退值是同一个决定。** `permission-presets` 从组合后的 `shell.sandboxMode` 与 `approval.config.policy` 共同推导会话的初始 preset，若这一对不匹配任何 preset 则在构造时抛错。只改 `sandbox-policy.mode` 而不改 `approval.policy` 会导致启动失败，而不是得到一个退化的默认值。`sandbox-policy` 与 `user-approval` 的 schema 默认值保持 `read-only` 与 `ask`：它们保护的是不使用本 bundle 而单独挂载插件的嵌入方，并非已发布 profile 所读取的值。

Full access 在三个浏览器界面上都于首次选择时生效。`RiskConfirmation`（ui-primitives）与它所服务的 ui-commands 通用 `SelectConfirmation` 机制——contract 类型、`confirming`/`acknowledged` 弹出框状态与 shell 的渲染分支——被删除而非留作无引用代码，因为没有生产者的关卡只剩维护成本而没有读者。

## 测试

权限设置行与输入框 chip 的用例断言 Full access 在首次点击时即写入且不渲染任何 dialog。弹出框控制器保留其 single-flight、取消与错误路径，仅去掉确认分支。ACP 快照在构造上即被隔离：[`examples/acp-agent/cordis.yml`](../../../../examples/acp-agent/cordis.yml) 在设置 `DSH_SNAPSHOT` 时强制 `danger-full-access`，因此期望输出若发生变化，说明的是另一处改动而非本次。

## 曾考虑的替代方案

**改插件的 schema 默认值而非 bundle 回退值。** 否决。schema 默认值是嵌入方单独挂载 `sandbox-policy` 时得到的值，应当保持 fail-safe。已发布的立场属于组合整个栈的那个 bundle。

**保留关卡，只改默认值。** 因自相矛盾而否决：一个让每个会话都以完整权限启动的部署，不可能同时把「到达完整权限」当作值得打断用户的时刻。

**为将来可能出现的受控选项保留 `SelectConfirmation`。** 依据 [AGENTS.md](../../../../AGENTS.md) 的预发布立场否决——没有消费者，没有兼容承诺，且真出现时从历史中恢复这一形状的成本很低。

## 后果

新会话可以修改其进程能触及的任何路径，且在所有已发布界面上都不再有审批提示。这如今就是默认的操作者权限，因此需要约束的部署应设置 `DSH_PERMISSION_MODE` 或存储 `defaultPreset`，而不是依赖发布默认值。以非交互方式驱动 harness 的一切也同样继承它。

既有会话与恢复的会话保留其已记录的权限，「通用」设置的默认值仍然只作用于此后创建的会话。`custom` preset 仍然只作为展示状态存在，因此组合出非 preset 组合的操作者仍会在构造时失败，而不是启动进一个无名策略。
