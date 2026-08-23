# Agent Note：Subagent 对话在工作区侧边栏中嵌套显示

Status: implemented

[English](2026-08-23-subagent-sidebar-nesting.md) | 中文

## 问题

[subagent 目录决策](../../implemented/feature/2026-07-27-web-subagent-conversations.zh.md)让分组与扁平侧边栏彻底隐藏每一条 `origin: 'subagent'` 行，因此由 subagent 派生出的对话只能通过 parent 头部的目录入口触达。用户无法从侧边栏浏览或搜索自己的 subagent 对话；而当一条会话的派生谱系变得不可达（parent 被归档或缺失）时，它在侧边栏中完全没有回退路径。

## 决策

`packages/client/ui-workspace/src/client/tree.ts` 中新增的 `resolveSubagentAttachment()` 沿每条 subagent-origin 会话的 `parentId` 向上查找最近的可渲染祖先，并将其作为 `SessionNode` 的 child 递归嵌套在该祖先之下——当祖先本身也是 subagent 行时，嵌套深度可以超过一层。找不到可渲染祖先的会话（parent 缺失、已归档，或因为空白而被隐藏）会被提升为顶层 Ungrouped 行，而不是被丢弃；一个 `resolving` 守卫在某次遍历重新发现正在处理中的会话时选择提升而非无限循环。`deriveGroups` 与 `deriveSearchResults`（`deriveFlat` 本就包含全部会话）不再整体排除 subagent 行；扁平模式与搜索仍将每一条会话——包括 subagent-origin 会话——渲染为顶层行，嵌套只是分组模式下的展示方式。`GroupNode.sessions` 仍然只保留顶层内容，因为拖拽排序与折叠上限截断都按位置索引这个数组；嵌套 child 只存在于 `SessionNode.children` 中。

拥有 subagent 分支的行会渲染一个默认折叠的展开控件（`WorkspaceBrowser.tsx` 中的 `SessionRowTree`），显示该分支下嵌套后代的总数。展开时会调用新增的 `observeSubagents(parentSessionId, open)` 注入回调，实时订阅该分支的目录成员状态；折叠则释放该订阅。包含当前选中会话的分支在挂载时会自动展开，但不会覆盖操作者已显式折叠的分支（通过分支 id 是否存在于持久化的 `sessionExpansion` 映射中判断，而非其取值）。视图 store 的 `WorkspaceViewState` 新增了 `sessionExpansion: Record<string, boolean>` 以及 `setSessionExpanded`/`pruneSessionExpansion` 两个 action；由于持久化结构发生变化，持久化 key 从 `dsh.workspace.view.v5` 升级为 `v6`。

无论嵌套还是被提升，subagent-origin 行都不可拖拽，也不渲染 Fork/Archive/Rename 菜单，分组模式与扁平模式下均如此。`SessionNode` 新增了可选的 `depth`、`children`、`subagent`、`parentId`、`subagentDescendantCount` 字段；`SearchResultNode` 新增了 `subagent`/`parentId`。打开一行会经过新增的 `openRowTarget()` 辅助函数：普通行直接调用 `open(id)`，subagent 行则调用新增的注入回调 `openSubagentChild(parentSessionId, childSessionId)`。`openSubagentChild` 会先解析该 child 的目录地址（若地址尚未发现，会先刷新 parent 的目录），仅在抛出异常时才回退到普通 `open()`——直接调用 `open(childId)` 虽然能成功，但语义是错的：它无法解析出 subagent 地址，导致 `configureSubagent` 永远不会触发，一个 one-shot child 会得到可编辑输入框，而不是本应由目录地址驱动的只读输入框。

蓝色运行中后代活动指示器、其悬浮/无障碍计数，以及待处理交互/运行中/已完成的优先级规则均与被取代的旧记录保持一致；区别在于这些规则现在按嵌套树中的每一行分别生效，而不是预先聚合到最近的可见普通祖先行上。

### Fork 不对称性

由 `subagent_fork` 模型**工具**创建的 fork 携带 `origin: 'subagent'` 与 `parentId`，因此会像其他 subagent-origin 会话一样嵌套显示。而由 **GUI 的 Fork 按钮**创建的 fork 携带用于谱系的 `parentSession`，但没有 `origin`，因此 `topLevelVisible()` 会将其视为普通会话，无论从哪一行发起 fork，它都保持为顶层同级行。这种不对称是有意为之，而非缺口：只有 `subagent_fork` 才会产生嵌套与只读输入框所依赖的、由描述符支撑的目录成员关系。

## 取代关系

本决策推翻了[subagent 目录决策](../../implemented/feature/2026-07-27-web-subagent-conversations.zh.md)"Client object layer and presentation"一节中的一句话："Session list summaries and incremental Host frames project it so grouped and flat sidebars omit duplicate child rows while preserving ordinary forks."（会话列表摘要与增量 Host 帧据此投影，使分组与扁平侧边栏在保留普通 fork 的同时省略重复的 child 行）。该记录的其余范围——可继续/one-shot 约定、Host adapter 与 wire contract、通用路由的拒绝逻辑，以及头部目录本身——保持不变、仍然有效；这是一次部分取代，因此两条记录都保持活跃并互相交叉引用，而不是合并为一条。

## 已考虑的替代方案

**保留头部目录作为唯一的侧边栏路径，并新增一个"跳转到 subagent"的搜索快捷方式，而不是嵌套显示。** 已否决：这无法修复根本缺口（对话在侧边栏中没有普通入口），还会新增一个需要维护的并行导航入口。

**在扁平模式与搜索结果中也嵌套 subagent 行。** 已否决：扁平模式本就明确是不分组、不嵌套的视图，搜索结果本就是扁平的排序列表；在两者中嵌套都会与它们自身的约定相矛盾，而不是延伸分组模式的约定。

**丢弃孤立的 subagent 对话（parent 缺失/已归档），而不是提升它。** 已否决：本次变更的产品不变式是任何对话都不会因此变得不可达；提升为 Ungrouped 保住了这一点，代价是该会话渲染出的位置不再与其产品语义上的 `origin` 一致。

**为每个分支都预先递归拉取并缓存目录。** 出于成本考虑已否决：`observeSubagents` 只订阅展开中的分支，与头部目录既有的惰性展开设计保持一致，而不是新增一次覆盖全树的即时读取。

## 测试

`tree.client.spec.ts` 覆盖了在派生行下嵌套、孤立/parent 已归档/循环链的提升、空白 child 的隐藏、fork 谱系互不干扰，以及扁平模式"不嵌套"这一不变式。`rows.client.spec.tsx` 覆盖了 subagent 行上的拖拽/菜单屏蔽（以及该屏蔽不会泄漏到普通行）、展开控件的渲染与"切换但不打开"行为，以及 `observeSubagents`/`openSubagentChild` 的接线。`workspace-browser.client.spec.tsx` 与 `apply.client.spec.ts` 端到端覆盖了注入回调约定。

## 影响

- 侧边栏的每次派生现在都需要一次逐行嵌套计算（`resolveSubagentAttachment`）；开销随会话数量增长，复用既有的 `SessionListState.byId` map，除了本就存在的 `observeSubagents` 分支订阅之外不产生额外的网络读取。
- 变更后首次加载时，`dsh.workspace.view.v5` 的持久化状态会被丢弃而非迁移：视图 store 本就把版本号提升当作有意的重置（预发布阶段的立场，不承诺磁盘兼容性），因此操作者只会丢失展开/折叠与排序偏好，不会丢失会话数据。
- 仅凭侧边栏位置仍然无法区分"subagent 对话的 GUI fork"与其他任何普通 fork，这与既有目录自身对 origin/谱系的区分方式一致；这被视为与产品其余部分保持一致，而非新增的缺口。
