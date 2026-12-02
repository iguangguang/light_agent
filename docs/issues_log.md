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
