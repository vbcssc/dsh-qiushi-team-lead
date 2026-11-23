# 安装

## 顺序

**先装成员包，再装 Lead 包。** Lead 包从成员包读纪律正文（`text/member-discipline.md`），两侧段落名必须逐字一致，成员包不在时 Lead 包加载即失败。

```sh
# 1. 成员预设
# 2. Lead 预设（本包）
```

两者都装在 **`desktop`** profile，和 `dsh-qiushi-team` 一样。

## 从桌面版界面安装

打开「插件管理」→ 从本地目录安装，路径分别填：

```
D:/docker_and_big_models/开源仓库-分析区/dsh-qiushi-team-member
D:/docker_and_big_models/开源仓库-分析区/dsh-qiushi-team-lead
```

装完重启，模式选择里出现 **「求是 Team Lead 模式」**（order 8）与 **「求是 Team Member 模式」**（order 9）即成功。

## 装之前确认

- profile 的 `node_modules` 里没有同名残留，否则会报 `already registered`。
- profile 选了 `@deepseek-ai/dsh-experimental-agent-team-profile`（或任何挂载 `agent-team` +
  `tool-agent-team` 的 bundle）。没选时预设仍会出现、仍可选，但没有 `spawn_teammate`，
  `qiushi-team-role` 行会安静退场（它需要 `agentTeams` 服务才能判定谁是队友）。

## 开发时

```sh
cd dsh-qiushi-team-lead
npm run preset && npm run check && npm run unit
```

`node_modules` 需要能解析 `@deepseek-ai/cordis` 等包。本机做法是指向
`dsh-zcode/node_modules` 的目录联接（junction）：

```
mklink /J dsh-qiushi-team-lead\node_modules dsh-zcode\node_modules
```

Git Bash 下 `ln -s` 会因为权限失败，要用 `cmd /c mklink /J`。
