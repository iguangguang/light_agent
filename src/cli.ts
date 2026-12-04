#!/usr/bin/env node
import "dotenv/config";
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { createProviderFromEnv } from "./provider.js";
import { builtinTools } from "./tools/index.js";
import { runAgentLoop } from "./loop.js";
import type { AgentMessage } from "./types.js";

const SYSTEM_PROMPT = `你是 light_agent，一个精简的编码/运维助手。
你有这些工具：read_file、write_file、run_shell，需要时就调用它们。
回答简洁。任务完成后明确说出来，不要再继续调用工具。`;

async function main() {
  const provider = createProviderFromEnv();
  console.log(`[light_agent] provider = ${provider.name}`);

  const messages: AgentMessage[] = [{ role: "system", content: SYSTEM_PROMPT }];

  // 累计本次会话的 token 用量，方便观察成本
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;

  const rl = readline.createInterface({ input: stdin, output: stdout });
  console.log("请输入你的请求（Ctrl+C 退出）。\n");

  let closed = false;
  rl.on("close", () => { closed = true; });

  while (true) {
    let userInput: string;
    try {
      userInput = await rl.question("> ");
    } catch {
      break; // stdin 被关闭，正在等待输入时触发
    }
    if (closed) break;
    if (!userInput.trim()) continue;

    messages.push({ role: "user", content: userInput });

    await runAgentLoop(messages, {
      provider,
      tools: builtinTools,
      onEvent: (ev) => {
        switch (ev.type) {
          case "assistant_text":
            console.log(`\n[assistant] ${ev.text}\n`);
            break;
          case "tool_call":
            console.log(`  -> 调用 ${ev.name}(${ev.args})`);
            break;
          case "tool_result":
            console.log(
              `  <- ${ev.name} ${ev.isError ? `错误[${ev.errorKind ?? "未分类"}]` : "ok"}: ${truncate(ev.result, 300)}`,
            );
            break;
          case "usage":
            totalPromptTokens += ev.usage.promptTokens;
            totalCompletionTokens += ev.usage.completionTokens;
            console.log(
              `  [tokens] 本次 prompt=${ev.usage.promptTokens} completion=${ev.usage.completionTokens}` +
                ` | 累计 prompt=${totalPromptTokens} completion=${totalCompletionTokens}`,
            );
            break;
          case "agent_end":
            console.log(`[结束: ${ev.reason}]`);
            break;
          case "max_turns_reached":
            console.log(
              `[已达到单轮对话最大工具调用次数上限 (${ev.maxTurns})，agent 被强制停止。` +
                `如果任务没有完成，可以换个更小的子任务重新描述一次。]`,
            );
            break;
        }
      },
    });
  }
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + "..." : s;
}

main().catch((err) => {
  console.error("出现致命错误:", err);
  process.exit(1);
});
