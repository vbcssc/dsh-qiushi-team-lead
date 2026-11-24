# dsh-qiushi-team-lead

求是 **Team Lead** 模式：求是方法论之上，再加一段只讲「Lead 该做什么」的纪律；并且让被派出去的人拿到的是**成员**纪律，不是 Lead 纪律。

不改动 Harness 源码，不 fork 任何上游整包。

## 它比 dsh-qiushi-team 多了什么

| 项 | `dsh-qiushi-team` | 本包 |
|---|---|---|
| 求是方法论（order -400） | 有 | 有（同一份正文） |
| Lead 纪律（order -395） | 无 | **新增** `qiushi:team-role` |
| 子代理与编排工具 | 五行全关闭 | **三关 + 两删 + 两关**（唯一的委派通道是团队工具行） |
| `spawn_teammate` 队友的纪律 | 继承 Lead 的 | **换成成员纪律**（`qiushi-team-role` 行） |
| 预设 id / order | `qiushi-team` / 7 | `qiushi-team-lead` / 8 |

配套的成员预设是 [dsh-qiushi-team-member](../dsh-qiushi-team-member)，本包从它读纪律正文，
两边段落名必须逐字一致。

## 委派只有一条通道

Lead 只用团队工具行派活：`spawn_teammate` + `team_task_*`。

**五行关闭**：
- 子代理：`tool-subagent`、`tool-subagent-control`、`tool-subagent-fork`
- 编排：`workflow-ptc`、`tool-workflow`

**两行删除**：`tool-subagent-zcode-explore`、`tool-subagent-zcode-general`——它们是
`dsh-zcode` 的两个具名子代理，本包不是 zcode 模式，留着只会让读者以为这些工具存在、可以打开，
还白占两条 `tool-subagent` 插件项。

关掉它们不是顺手，是刻意的：只要 `subagent` 还开着，模型面前就同时有「派个队友」和「派个子代理」
两个入口，而它没有任何依据在两者之间选择——那是在让它做关于 harness 的决定，而不是关于工作的决定。
少而明确的通道才是重点。

关掉的行里有两行即使只想开也开不了：`tool-subagent-control` 会自己注册 `send_message` /
`interrupt_agent` / `list_agents`，而团队工具行已经提供了这三个名字，两边同时开就是重复注册；
`tool-subagent-fork` 的后端声明 `capabilities.agentPreset: false` 且 `inheritsParentContext: true`，
`dsh-subagent` 的 `assertCapabilities()` 对「带 `agentPreset` 却继承父上下文」的请求直接抛
`UNSUPPORTED_CAPABILITY`，开它只会得到一个每次调用都失败的 `subagent_fork`。

### 为什么连 workflow 也关

`workflow-ptc` 是引擎、`tool-workflow` 是给模型的那个工具：模型写一段 JS，在沙箱 Node 进程里跑，
用 `agent()` 钩子批量派子代理，返回一个 JSON。它本身是 dsh 标准预设的一部分，能力也是真的。

关掉的理由不是它没用，而是**它派出的 worker 纪律不一致**：`workflow-ptc` 调 `startActivation` 时
不传 `agentPreset`（`workflow-ptc/src/host.ts`），worker 于是加入**调用者**的组合，拿到的是 Lead
纪律而不是成员纪律；`delivery: 'caller'` 又意味着模型只看到脚本的最终 JSON，看不到 worker 说的话，
worker 也不进团队名册、不能用 `send_message` 回来。

两条派活通道、两套纪律，比一条通道更糟：模型会按成本而不是按「这活需要哪种纪律」去挑，
而结果里没有任何东西说明它挑了哪条。所以这里只有 `spawn_teammate`。

代价要讲清楚：`qiushi-team-member` 因此只能通过遮蔽路径被用上，不再能作为独立子预设挂载。
队友拿到的成员纪律照旧成立，不存在的是「派一个真正跑该预设的工人」这条路。

## 队友怎么拿到成员纪律

Team 名册不转发预设（`SpawnTeammateRequest` 没有该字段，`spawnAdmitted` 调 `startActivation`
时只传 `prompt` 和 `parent`），所以队友必然继承 Lead 这份组合。`qiushi-team-role` 行于是在队友
**自己的 scope** 上注册同名段落 `qiushi:team-role`，把继承来的 Lead 纪律遮蔽掉。

同名不是巧合，是机制：`systemPrompt.section()` 的契约写明「近处 scope 的同名段落遮蔽外层同名段落」。
两侧段落名或 order 漂了不会报错，只会变成两段纪律同时渲染——所以两个包的 `npm run check`
都会断言两侧逐字一致。

### 这条路的两个硬事实（实测得出，不是推断）

**一、段落继承要靠在不在，取决于 scope 父链。** 子 agent 的 ctx 是
`createScope(loopCtx, agent)`——以 agent 对象为 key、本身**没有**父链；继承来自
`applyChildComposition` → `agentPresets.composeFrom` → `join` → `bindScopeParent(childKey, generation.key)`。
挂上这条链，子 agent 才真的读到 Lead 的 `qiushi:team-role`，遮蔽才有对象。

**二、`agent/created` 的监听必须 `{ global: true }`。** 事件派发走
`scopeTarget(agent, agent)`，路由键就是 **agent 对象本身**，而 agent 的 scope key 也是它自己、
没有父链。于是挂在预设 scope 上的监听器**永远收不到**队友的创建事件——本行的第一版正是这么写的，
它一次都没触发过，而且没有任何报错。真实源码里这个事件的订阅者全都用 `{ global: true }`
（`session-controller/src/state/listener.ts`、`file-reference-local/src/index.ts`），原因就在这里。

全局订阅的代价是能看到进程内**所有** agent，所以 `tryMembership(...).role === 'teammate'` 与
`composedPreset(root.ctx) === 'qiushi-team-lead'` 两道闸不是防御性代码，是正确性的一部分。
`npm run unit` 的第一项（`census.mjs`）把这两条事实都钉成回归断言。

### 这条路不做什么

- **不换预设 id。** 队友会话头里的 `agentPreset` 仍是 `qiushi-team-lead`。任何按这个字段过滤的东西
  （包括 `dsh-agent-team-tools` 的 `promptPresets`）看到的仍是 Lead。
- **不收窄工具面。** 队友拿到的是 Lead 的整套工具，这和「成员也能干活」是一致的；收窄是另一个决定。
- **只管本预设的 Team。** 判定要求 `composedPreset(membership.root.ctx) === 'qiushi-team-lead'`，
  别的 Lead 预设开的 Team 不受影响。

## Lead 纪律讲了什么

写在 [`text/lead-discipline.md`](text/lead-discipline.md)：自己的活是整合而非生产 · 派活前先定分片与
验收 · 简报四件套（目标、可自检的验收条件、约束、上报节奏）· 双向通道怎么用 · 等谁、不轮询 ·
整合时重读产物 · 报给用户时区分「我验过的」和「队友说的」。

方法论讲「怎么决定做什么」，这份纪律讲「Lead 怎么做」，两层不重复。

## 自检

```sh
npm run preset   # 重新生成 cordis.patch.yml（唯一写入者）
npm run check    # 静态断言：身份、三行挂载、五行仍关、两行已删除、组内无未关的委派行、两侧段落一致、幂等
npm run unit     # 真机挂载：段落位置、非同源 scope 不泄漏、遮蔽真实发生、重复 announce 不炸
```

`npm run unit` 是这里唯一能证明「做法成立」的证据：它先在子 scope 断言**换之前**继承到了 Lead 纪律，
再断言**换之后**只剩成员纪律、且 Lead 自己的 scope 不受影响。只断言换之后的测试，在一个根本没继承
任何东西的 harness 上也会过。

## 已知限制

1. 队友的 `agentPreset` 仍是 Lead 的（见上）。要做到真正换预设，只能给
   `SpawnTeammateRequest` 加一个可选 `agentPreset` 并由 `spawnAdmitted` 转发——那是改 dsh 源码。
   这也意味着本包**没有**任何路径能让子代理真正跑 `qiushi-team-member` 组合。
2. 队友的纪律是**文本替换**，不是独立组合：如果将来有人按 `header.agentPreset` 给队友加载别的插件行，
   那些行仍会按 Lead 的身份生效。
3. 装进 profile 后需要在模式选择器里手动选本预设；它不改 profile 的默认预设。
