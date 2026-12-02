# light_agent

A minimal TypeScript agent harness (ReAct loop: model ↔ tools), built from
scratch as a learning/reference project, inspired by the architecture of
`pi` (earendil-works/pi), Claude Code, and Codex.

## Structure

```
src/
  types.ts     — core message/tool/provider types
  provider.ts  — OpenAI-compatible provider adapter (works for the company
                 relay and DeepSeek — both speak the same protocol)
  loop.ts      — the ReAct agent loop (model call → tool execution → repeat)
  tools/       — built-in tools: read_file, write_file, run_shell
  cli.ts       — interactive CLI entry point
```

## Setup

```bash
npm install
cp .env.example .env   # fill in real API keys, .env is gitignored
npm run dev
```

`AGENT_PROVIDER` in `.env` switches between `relay` (company LLM gateway)
and `deepseek`.

## Status

Minimal working core: single-session, in-memory conversation, sequential
tool execution, no persistence yet. Next steps under consideration: session
persistence (JSON/SQLite), context compaction, parallel tool calls, a thin
HTTP API layer so a web frontend can reuse the same engine.
