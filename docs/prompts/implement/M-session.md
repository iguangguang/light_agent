# 实现任务：M-session（session 持久化）

## 1. 读取顺序

实现前依次读：
1. `docs/00_PRD.md`（FR-04）
2. `docs/01_TECH_DESIGN.md` 第 2 节（M-session 设计）
3. `src/types.ts`（AgentMessage 等现有类型，不要重新定义）
4. `src/loop.ts`、`src/cli.ts`（理解现有数据流，不要改 loop.ts 的对外接口）

## 2. 冻结的接口契约（不可更改）

```ts
// src/session.ts 必须导出这个形状
export interface SessionMeta {
  id: string;
  createdAt: string;
  updatedAt: string;
  title?: string;
}

export interface SessionStore {
  create(): Promise<string>;
  append(sessionId: string, message: AgentMessage): Promise<void>;
  load(sessionId: string): Promise<AgentMessage[]>;
  list(): Promise<SessionMeta[]>;
}
```

- 存储：`~/.light_agent/sessions/<session_id>.jsonl`，每行一条 JSON
- 第一行是 `{"type":"meta","meta":<SessionMeta>}`，之后每行是 `{"type":"message","message":<AgentMessage>}`
- `~` 用 `os.homedir()` 解析，不要硬编码路径

## 3. 要创建/修改的文件

- 新建 `src/session.ts`：实现 `SessionStore`（函数 `createFileSessionStore(): SessionStore`）
- 修改 `src/cli.ts`：
  - 启动时解析命令行参数：无参数 → 新建 session；`--continue <id>` → 恢复该 session 并把历史塞进
    内存 `messages[]`（恢复后要能让用户看到"已恢复 N 条历史消息"的提示）
  - 每次 `messages.push(...)`（无论是 user 消息还是 loop 内部产生的 assistant/tool 消息）之后，
    同步调用 `sessionStore.append(...)` 落盘。loop.ts 内部不需要知道 session 的存在——
    持久化只在 cli.ts 这一层做，不要把 SessionStore 传进 `runAgentLoop`
  - 新增一个无参子命令 `--list`：列出所有 session（id、createdAt、title），不进入交互模式

## 4. 步骤顺序 / 规则

1. 先写 `session.ts` 的纯逻辑，不依赖 cli.ts
2. 任何一行写入失败（比如磁盘满、JSON 序列化失败）要抛出明确错误，不能静默吞掉
3. `load()` 读取时，如果某一行 JSON 解析失败（比如进程中途被杀留下半行），跳过那一行，
   记录一个 `console.warn`，不要让整个恢复失败
4. title 取第一条 role=user 的消息内容，截断到 50 字符

## 5. 测试要求

写在 `src/session.test.ts`（用 node 自带 `node:test` + `node:assert`，不引入新的测试框架依赖）：

- test 1：`create()` 后 `list()` 能看到它
- test 2：`append()` 几条消息后 `load()` 能拿回同样内容、同样顺序
- test 3：手动往 jsonl 文件追加一行损坏的 JSON，`load()` 仍能返回其余合法消息（不抛出）
- test 4：`list()` 在没有任何 session 时返回空数组，不报错

运行命令：`node --experimental-strip-types --test src/session.test.ts`
（如果 node 版本/tsconfig 导致这个方式跑不起来，改用 `npx tsx --test src/session.test.ts`，
并在交付说明里写清楚实际用的命令）

## 6. 交付物

1. diff 摘要
2. 测试运行的原始输出（不是"测试通过"这句话，要贴命令和真实输出）
3. 一次真实的 CLI 手动验证：跑一轮对话 → 退出 → `--continue <id>` 恢复 → 截图或终端输出证明
   历史确实被带回来了（比如问"我刚才让你干什么"，agent 答得出来）
4. 更新 `docs/01_TECH_DESIGN.md` 第 2 节末尾加一行"已实现"状态，更新 `docs/00_PRD.md` FR-04 状态

## 7. 停止条件（遇到以下情况停下来问，不要自己决定绕过）

- 发现 `AgentMessage` 类型不够用（比如要加字段才能存全信息）—— 先问，不要擅自改已冻结的类型
- Node 版本的 test runner 行为跟预期不一致
- 任何需要新增生产依赖（package.json dependencies，不包括 devDependencies 的测试工具）的情况
