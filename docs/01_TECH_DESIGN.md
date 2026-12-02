# light_agent — 技术方案

对应 `00_PRD.md`。本文档记录**模块边界、接口契约、现状**。只精确设计
"现在 + 下一步"的模块；远期模块只写一句话占位，不展开。

## 1. 当前架构（已实现）

```
src/
  types.ts     — 消息/工具/provider 核心类型
  provider.ts  — OpenAI 兼容协议适配层（relay、deepseek 共用一套代码）
  loop.ts      — ReAct 核心循环：调模型 → 执行工具 → 回填结果 → 重复
  tools/
    index.ts     — 工具注册表
    readFile.ts  — 读文件（20000 字符截断）
    writeFile.ts — 写文件（覆盖写，自动建父目录）
    runShell.ts  — 跑 shell 命令（30s 超时，10000 字符截断）
  cli.ts       — 交互式 CLI 入口，conversation 存在内存里
```

### 数据流

```
用户输入 → messages[] 追加 user 消息
  → runAgentLoop():
      provider.chat(messages, tools) → 模型返回 content + toolCalls
      若无 toolCalls → 结束本轮，打印最终回答
      若有 toolCalls → 逐个执行 → 包成 tool 消息追加回 messages → 再调模型
  → 循环（上限 25 轮，安全阀）
```

### 关键设计决定

| 决定 | 理由 |
|---|---|
| provider 层统一走 OpenAI 协议的 chat completions + tool_calls | relay（gpt-6.1-sol）和 deepseek 都兼容这个协议，一套代码两边用 |
| 工具执行顺序而非并行 | 当前只有 3 个工具，顺序执行足够，并行引入的复杂度（结果顺序、竞态）现在不值得 |
| run_shell 用 Node `exec`（非 spawn stream） | 简单；30s 超时够用；没有"长时间后台任务"需求前不用 spawn+stream |
| 工具结果截断在工具内部做，不在 loop 里做 | 不同工具的截断策略应该不同（read_file 按字符数，run_shell 按输出量），loop 层保持通用 |
| maxTurns=25 硬上限 | pi 本身没有这个上限（靠 model 自己决定停），但我们还没有 abort 信号/人工中断机制，先加个安全阀防止死循环刷爆 API 额度 |

## 2. 下一步模块：session 持久化（M-session）

### 为什么是这个优先

FR-04。现在每次重启 CLI，对话历史全丢。这是"学习demo"和"能用的工具"之间最大的差距——
没有这个，连续性任务（比如"昨天让你改的那个文件，继续改一下"）做不到。

### 接口契约

```ts
// src/session.ts

export interface SessionMeta {
  id: string;          // uuid
  createdAt: string;   // ISO timestamp
  updatedAt: string;
  title?: string;       // 可选，第一条 user 消息的摘要，方便列表识别
}

export interface SessionStore {
  // 新建一个 session，返回其 id
  create(): Promise<string>;
  // 追加一条消息到 session（增量写，不是整体覆盖）
  append(sessionId: string, message: AgentMessage): Promise<void>;
  // 读取完整历史（恢复用）
  load(sessionId: string): Promise<AgentMessage[]>;
  // 列出所有 session（给 CLI 做 "继续上次对话" 选择用）
  list(): Promise<SessionMeta[]>;
}
```

### 存储格式决定

用 **每个 session 一个 JSONL 文件**（参考 pi 的做法），不是 SQLite，不是单个大 JSON。理由：

- JSONL 是 append-only，写入成本低（不用整体重写整个历史），天然防止"写一半进程崩了文件损坏"
- 比 SQLite 简单，现阶段单用户不需要查询能力，SQLite 是过度设计
- 文件位置：`~/.light_agent/sessions/<session_id>.jsonl`（跟 Hermes 自己的 session 目录思路一致，不脏项目目录）

每行一条 JSON，对应一条 `AgentMessage`。第一行额外写一条 `{"type":"meta", ...}` 记录 SessionMeta。

### CLI 改动

- 启动时：`light_agent` 不带参数 → 新建 session；`light_agent --continue <id>` 或交互选择 → 恢复
- `loop.ts` 不需要改动（它只关心内存里的 `messages[]` 数组），session 持久化是 cli.ts 外层包一层：
  每次 `messages.push(...)` 之后，同步 `sessionStore.append(...)`

### 验收标准

1. 跑一次对话，退出 CLI，重新打开用 `--continue` 恢复，agent 记得之前的上下文
2. 杳看 `~/.light_agent/sessions/<id>.jsonl`，内容可读、每行合法 JSON
3. 进程中途被杀（kill -9），重启恢复，只丢最后没写完的那一条，不损坏整个文件

## 3. 远期模块占位（暂不展开设计）

- **Context compaction**：等实际遇到对话超过模型上下文窗口时再设计，不提前过度设计
- **HTTP API 层**：阶段 2 要做 Web 前端时，把 `loop.ts` 包成 FastAPI/Express 风格的 service，
  CLI 和 Web 都调同一套 API
- **工具执行隔离（容器化）**：阶段 2 给不信任的人用时再做
- **鉴权/配额**：阶段 2
- **并行工具调用**：工具数量/使用场景逼近瓶颈再做

## 4. 变更记录

- 2026-12-02：初版。记录当前已实现架构；设计 M-session（session 持久化）作为下一步任务。
