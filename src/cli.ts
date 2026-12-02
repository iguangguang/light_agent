#!/usr/bin/env node
import "dotenv/config";
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { createProviderFromEnv } from "./provider.js";
import { builtinTools } from "./tools/index.js";
import { runAgentLoop } from "./loop.js";
import type { AgentMessage } from "./types.js";

const SYSTEM_PROMPT = `You are light_agent, a minimal coding/ops assistant.
You have tools: read_file, write_file, run_shell. Use them when needed.
Be concise. When a task is done, say so plainly and stop calling tools.`;

async function main() {
  const provider = createProviderFromEnv();
  console.log(`[light_agent] provider = ${provider.name}`);

  const messages: AgentMessage[] = [{ role: "system", content: SYSTEM_PROMPT }];

  const rl = readline.createInterface({ input: stdin, output: stdout });
  console.log("Type your request (Ctrl+C to exit).\n");

  let closed = false;
  rl.on("close", () => { closed = true; });

  while (true) {
    let userInput: string;
    try {
      userInput = await rl.question("> ");
    } catch {
      break; // stdin closed mid-question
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
            console.log(`  -> calling ${ev.name}(${ev.args})`);
            break;
          case "tool_result":
            console.log(`  <- ${ev.name} ${ev.isError ? "ERROR" : "ok"}: ${truncate(ev.result, 300)}`);
            break;
          case "agent_end":
            console.log(`[done: ${ev.reason}]`);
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
  console.error("Fatal error:", err);
  process.exit(1);
});
