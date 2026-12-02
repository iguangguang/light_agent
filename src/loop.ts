// The ReAct agent loop. Deliberately minimal (no steering queue, no
// compaction, no subagents yet) — this is the core to build on top of.

import type { AgentMessage, LLMProvider, ToolDefinition } from "./types.js";
import { findTool } from "./tools/index.js";

export interface RunOptions {
  provider: LLMProvider;
  tools: ToolDefinition[];
  maxTurns?: number; // safety cap; pi itself has none, but we start conservative
  onEvent?: (event: LoopEvent) => void;
}

export type LoopEvent =
  | { type: "assistant_text"; text: string }
  | { type: "tool_call"; name: string; args: string }
  | { type: "tool_result"; name: string; result: string; isError: boolean }
  | { type: "turn_end" }
  | { type: "agent_end"; reason: string };

/**
 * Runs the agent loop starting from `messages` (which should already
 * include the system prompt and the new user message). Mutates and
 * returns the full message history.
 */
export async function runAgentLoop(
  messages: AgentMessage[],
  opts: RunOptions,
): Promise<AgentMessage[]> {
  const { provider, tools, maxTurns = 25, onEvent } = opts;

  for (let turn = 0; turn < maxTurns; turn++) {
    const response = await provider.chat(messages, tools);

    if (response.content) {
      onEvent?.({ type: "assistant_text", text: response.content });
    }

    messages.push({
      role: "assistant",
      content: response.content,
      toolCalls: response.toolCalls.length > 0 ? response.toolCalls : undefined,
    });

    if (response.toolCalls.length === 0) {
      onEvent?.({ type: "agent_end", reason: response.stopReason });
      break;
    }

    // Execute every tool call in this batch (sequentially, for simplicity).
    for (const call of response.toolCalls) {
      onEvent?.({ type: "tool_call", name: call.name, args: call.arguments });

      const tool = findTool(tools, call.name);
      let resultText: string;
      let isError = false;

      if (!tool) {
        resultText = `Unknown tool: ${call.name}`;
        isError = true;
      } else {
        try {
          const parsedArgs = JSON.parse(call.arguments || "{}");
          resultText = await tool.execute(parsedArgs);
        } catch (err) {
          resultText = err instanceof Error ? err.message : String(err);
          isError = true;
        }
      }

      onEvent?.({ type: "tool_result", name: call.name, result: resultText, isError });

      messages.push({
        role: "tool",
        toolCallId: call.id,
        toolName: call.name,
        content: resultText,
        isError,
      });
    }

    onEvent?.({ type: "turn_end" });
  }

  return messages;
}
