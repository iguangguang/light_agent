# 问题修复日志

Append-only。每次改动记一条，不覆盖历史。

---

### 2026-12-02｜初始骨架搭建

- 现象：无（新建项目）
- 内容：搭了最小 ReAct 循环（provider.ts / loop.ts / tools/ / cli.ts），relay 和 deepseek
  两个 provider 共用 OpenAI 兼容协议适配层
- 验证：`npx tsc --noEmit` 通过；实测 write_file→read_file 多工具调用链路，
  relay（gpt-6.1-sol）响应正常；单工具 run_shell 调用验证通过
- 遗留：
  1. CLI 的 readline `close` 事件处理有时序 bug（已修：用 try/catch 包 `question()`，
     不要用 `rl.on("close", process.exit)`，后者在 await 完成前就会杀进程）
  2. 对话历史只存内存，关闭 CLI 就丢（下一步 M-session 解决）

---

### 2026-12-02｜代码层面与架构层面优化（第一轮）

- 现象：代码可用但有几处明显短板——run_shell 不透出退出码、provider 调用失败直接
  崩溃无重试、token 用量完全没有记录、达到 maxTurns 上限时静默结束、工具错误没有
  分类导致模型纠错方向不明确。另外全部代码注释和用户可见文案是英文，不符合项目
  约定（中文优先）。
- 根因：第一版骨架只求跑通核心循环，这些健壮性/可观测性细节是刻意留到"优化阶段"
  才补的（见此前方案讨论）。
- 修改：
  1. `types.ts`：新增 `ToolError` 类（`kind: "validation"|"execution"`，execution 类
     可带 `exitCode`）；`ToolResultMessage` 加 `errorKind` 字段；新增 `TokenUsage` 类型，
     `ProviderResponse` 加可选 `usage` 字段
  2. `tools/runShell.ts`：失败时解析 `err.code`（退出码）和 `err.signal`（区分超时和
     普通非零退出），统一抛 `ToolError`，成功时也在输出前缀加 `[exit code: 0]`
  3. `tools/readFile.ts` / `writeFile.ts`：改用 `ToolError`，`read_file` 对 ENOENT/EISDIR
     做了针对性的 validation 类错误提示
  4. `provider.ts`：新增重试逻辑（`isRetryableError` 判断 503/429/5xx 和网络层错误，
     最多重试 1 次，间隔 1.5s）；从 OpenAI 响应里提取 `usage` 字段透出给上层
  5. `loop.ts`：`tool_result` 事件带上 `errorKind`；新增 `usage` 事件透出每轮 token 用量；
     达到 `maxTurns` 时触发新的 `max_turns_reached` 事件而不是静默 `break`
  6. `cli.ts`：system prompt 中文化；累计并打印本轮/累计 token 用量；渲染 `errorKind`
     和 `max_turns_reached` 的提示文案
  7. 全部 `.ts` 源文件注释、工具 description、CLI 文案、README、`.env.example` 注释
     统一改为中文
- 文件：`src/types.ts`、`src/provider.ts`、`src/loop.ts`、`src/cli.ts`、
  `src/tools/runShell.ts`、`src/tools/readFile.ts`、`src/tools/writeFile.ts`、
  `src/tools/index.ts`、`README.md`、`.env.example`
- 验证：
  - `npx tsc -p . --noEmit` 通过，无编译错误
  - 实测 `run_shell` 跑 `exit 7`：输出 `[exit code: 7]`，`errorKind=execution`，
    模型正确读出退出码并回答
  - 实测 `read_file` 读不存在的文件：`errorKind=validation`，提示"文件不存在"
  - 实测 `write_file` → `read_file` 多工具链路：功能无回归，token 用量正确累加
    （本次/累计两组数字都对）
- 遗留/风险：
  - 重试目前只覆盖 `provider.chat()` 这一层，工具执行本身（比如 run_shell 的网络型
    命令）没有重试，暂不需要
  - token 用量只在内存里累计，CLI 退出后不保留；等 M-session 做完后应考虑把 usage
    也写进 session 文件
