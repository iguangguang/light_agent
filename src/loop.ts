// ReAct agent 循环。刻意保持精简（没有 steering 队列、没有 context
// compaction、没有 subagent）——这是后续往上叠功能的核心骨架。

import { ToolError, type AgentMessage, type LLMProvider, type TokenUsage, type ToolDefinition } from "./types.js";
import { findTool } from "./tools/index.js";

export interface RunOptions {
  provider: LLMProvider;
  tools: ToolDefinition[];
  maxTurns?: number; // 安全阀上限；pi 本身没有这个限制（靠模型自己决定停），我们先保守一点
  onEvent?: (event: LoopEvent) => void;
}

export type LoopEvent =
  | { type: "assistant_text"; text: string }
  | { type: "tool_call"; name: string; args: string }
  | { type: "tool_result"; name: string; result: string; isError: boolean; errorKind?: "validation" | "execution" }
  | { type: "usage"; usage: TokenUsage }
  | { type: "turn_end" }
  | { type: "agent_end"; reason: string }
  | { type: "max_turns_reached"; maxTurns: number };

/**
 * 从 `messages`（应已包含 system prompt 和新的 user 消息）开始运行 agent 循环。
 * 会原地修改并返回完整的消息历史。
 */
export async function runAgentLoop(
  messages: AgentMessage[],
  opts: RunOptions,
): Promise<AgentMessage[]> {
  const { provider, tools, maxTurns = 25, onEvent } = opts;

  for (let turn = 0; turn < maxTurns; turn++) {
    const response = await provider.chat(messages, tools);

    if (response.usage) {
      onEvent?.({
        type: "usage",
        usage: {
          promptTokens: response.usage.promptTokens,
          completionTokens: response.usage.completionTokens,
          totalTokens: response.usage.totalTokens,
        },
      });
    }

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
      return messages;
    }

    // 顺序执行这一批工具调用（目前工具少，顺序执行足够，暂不做并行）
    for (const call of response.toolCalls) {
      onEvent?.({ type: "tool_call", name: call.name, args: call.arguments });

      const tool = findTool(tools, call.name);
      let resultText: string;
      let isError = false;
      let errorKind: "validation" | "execution" | undefined;

      if (!tool) {
        resultText = `未知工具: ${call.name}`;
        isError = true;
        errorKind = "validation";
      } else {
        try {
          const parsedArgs = JSON.parse(call.arguments || "{}");
          resultText = await tool.execute(parsedArgs);
        } catch (err) {
          isError = true;
          if (err instanceof ToolError) {
            resultText = err.message;
            errorKind = err.kind;
          } else if (err instanceof SyntaxError) {
            // JSON.parse 失败：模型给的参数不是合法 JSON，这明确是 validation 类错误
            resultText = `工具参数不是合法 JSON: ${err.message}`;
            errorKind = "validation";
          } else {
            resultText = err instanceof Error ? err.message : String(err);
          }
        }
      }

      onEvent?.({ type: "tool_result", name: call.name, result: resultText, isError, errorKind });

      messages.push({
        role: "tool",
        toolCallId: call.id,
        toolName: call.name,
        content: resultText,
        isError,
        errorKind,
      });
    }

    onEvent?.({ type: "turn_end" });
  }

  // 达到 maxTurns 上限：这不是正常结束，要明确告知用户，而不是静默退出
  onEvent?.({ type: "max_turns_reached", maxTurns });
  return messages;
}
