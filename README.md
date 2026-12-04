# light_agent

一个从零搭建的精简 TypeScript agent harness（ReAct 循环：模型 ↔ 工具），
作为学习/参考项目，架构思路参考了 `pi`（earendil-works/pi）、Claude Code
和 Codex。

## 项目结构

```
src/
  types.ts     — 核心类型：消息、工具、provider、结构化工具错误（ToolError）
  provider.ts  — OpenAI 兼容协议的 provider 适配层（公司中转和 DeepSeek
                 共用一套代码，因为两者都走同一套协议），带单次失败重试
  loop.ts      — ReAct 核心循环：调模型 → 执行工具 → 回填结果 → 重复
  tools/       — 内置工具：read_file、write_file、run_shell
  cli.ts       — 交互式 CLI 入口
```

## 环境搭建

```bash
npm install
cp .env.example .env   # 填入真实的 API key，.env 已加入 .gitignore
npm run dev
```

`.env` 里的 `AGENT_PROVIDER` 控制走 `relay`（公司内网中转）还是 `deepseek`。
日常默认用 relay（额度不受限）；DeepSeek 留作谷价时段（约 00:30-08:30）
批量任务的备用选项，现在靠手动切换环境变量，暂未自动化。

## 已实现的能力

- ReAct 核心循环：多轮工具调用，上下文正确维持（tool_call_id 配对）
- provider 可切换，两边共用一套 OpenAI 协议适配代码
- 网关偶发性错误（503/429/网络超时）自动重试一次
- 每轮对话的 token 用量统计并在 CLI 里实时显示（累计 prompt/completion）
- 工具错误分两类：`validation`（参数错，模型应改参数重试）和
  `execution`（执行失败，模型该换个方法），`run_shell` 的错误会带上真实退出码
- 达到单轮最大工具调用次数上限（默认 25）时会给出明确提示，而不是静默退出

## 现状与下一步

当前是单 session、对话历史存在内存里，关闭 CLI 就丢失，还没有持久化。
下一步按 `docs/01_TECH_DESIGN.md` 的计划做 session 持久化（JSONL 落盘，
支持恢复）。更远期的事（context compaction、并行工具调用、HTTP API 层、
多用户/计费）见 `docs/00_PRD.md` 的范围说明，现在不提前做。

## 文档

- `docs/00_PRD.md` — 产品需求、范围边界、各阶段验收标准
- `docs/01_TECH_DESIGN.md` — 技术方案、模块接口契约
- `docs/issues_log.md` — 问题修复日志（append-only）
- `docs/prompts/implement/` — 给 AI coding agent 用的具体实现任务提示词
