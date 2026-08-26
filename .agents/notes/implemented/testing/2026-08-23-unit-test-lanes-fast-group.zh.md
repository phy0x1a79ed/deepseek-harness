# Agent Note：单元测试车道、标签分组与精简的快速默认

Status: implemented

[English](2026-08-23-unit-test-lanes-fast-group.md) | 中文

## 问题

单元测试清单此前作为一次不加区分的 Vitest 调用运行：在 16 核参考开发机上约 870 个文件、1.4 万个测试、约 200 秒墙钟——对需要 5 秒内信号的评估回路来说太慢。拥有持久化存储或子进程生命周期的套件在满并发下失败（一次基线运行中 11 个测试），而每次经 pnpm 包装器调用都要在 Vitest 启动前付出约 2 秒 CPU 密集的 CLI 引导。

## 决策

清单划分进三个车道，声明在 [`scripts/test-lanes.ts`](../../../../scripts/test-lanes.ts)：`unit` 满并行运行；`process-bound` 套件各获得一个无争用的 forked worker；`serialized` 套件拥有跨并发文件共享的主机资源——持久化存储锁、追加/回滚字节记账、解码预算、进程组收割——逐个文件运行。`verify-test-lanes` 门禁证明每个条目都存在、落在 include 范围内、且只被一个车道认领；Vitest 对失效的 include 以 0 退出，因此清单不允许静默漂移。

根配置的选择经 `scripts/test-group.ts` 作为两次顺序调用执行：先并行主体（`unit` 加 `process-bound`），随后 `serialized` 项目独自运行在主体留下的安静主机上。顺序执行才是安静主机的来源；两个阶段并发时，脆弱套件仍会失败，且总墙钟拉长到约 460 秒。

标签分组选择可重叠的子集：`fast`、`frontend`、`backend`、`all`。被两个分组共享的套件只运行一次，且在其所属车道内。默认的 `test` 命令选择快速分组；`test:all` 扫过完整清单，每个需要全量扫描的消费者（`check-all` 的单元叶子、sandbox 工作流的 darwin-parity 步骤）都显式指名它。

快速车道是评估回路的入口：每个测试领域精选一个历史上快速的套件，由精简的 `vitest.fast.config.ts` 运行（forks 池、source-plane 解析、共享的 invariant setup、收紧的单测试超时、无 coverage 机制）。成员筛查（`verify-fast-lane`）拒绝不存在的条目、清单之外的条目、持久化存储路径、jsdom pragma 与进程派生来源。整条车道的墙钟由 `run-fast-lane-gate` 以 `FAST_LANE_BUDGET_MS`（4000）约束：它运行与评估回路完全相同的命令——纯 `node node_modules/vitest/vitest.mjs run --config vitest.fast.config.ts`，无 pnpm 包装器、无 tsx loader——超预算即失败并点名最慢的文件。共享的 decorator 插件改为惰性加载 TypeScript，使配置求值退出所有车道的引导路径；快速车道在首个 worker 启动前约 0.8 秒完成引导。

## 已考虑的替代方案

**对易碎套件重试至绿色。** 拒绝：浮出的 flake 就是 bug，重试把响亮的失败变成间歇性失败。

**从默认命令中移除慢套件。** 拒绝：本次变更是对清单分类；coverage 的 include、阈值与 CI 语义原封不动。

**让 serialized 项目与并行主体并发运行**（仅 `fileParallelism: false`）。以测量拒绝：脆弱套件在并行主体旁仍会失败，因为它们的敌人是被打满的主机，而非车道内并发。

**快速车道使用 worker threads 或关闭隔离。** 拒绝：每文件 fork 隔离是稳定性立场（[jsdom Web Storage 归属](2026-07-30-vitest-jsdom-webstorage-ownership.zh.md)），共享模块状态用幽灵 flake 换速度。

**加速 pnpm 本身。** 拒绝：成本在上游 CLI 包引导，不在仓库配置；运行器绕开包装器，而不是改动 `packageManager` 钉子。

## 后果

`pnpm run test` 不再意味着全量扫描；想要全部的 agent 必须显式说 `test:all`。快速车道以约 3.4–3.9 秒的暖态墙钟持有 14 个套件，低于其 4 秒预算，且增长受门禁约束：参考机上每文件 fork 开销（边际约 110 毫秒）压过并行收益，新条目必须保持计时门禁绿色。serialized 车道以 13 个套件起步；当其套件能在满并发下存活时条目随之燃烧殆尽。

全量扫描的确定性保留一小段测量到的残差：1.4 万个主体测试中仍会偶发孤立的时序受害者（`acp-demo` 任务准入与 `tool-subagent-report` 忙碌父批处理各出现一次）；其修复属于各自的包，而非车道摆放。两个 `session-persistence-sqlite` 测试在空闲机器上同样失败——journal-mode 节奏 stub 与随机化 differential（其工作负载超出 60 秒超时）——因此它们与调度无关，归该包所有。车道成员既不导致也不修复它们。
