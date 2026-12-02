// OpenAI-compatible provider adapter. Works for both the company relay
// (gpt-6.1-sol via /v1) and DeepSeek (deepseek-chat), since both speak
// the OpenAI chat-completions + tool_calls protocol.

import OpenAI from "openai";
import type {
  AgentMessage,
  LLMProvider,
  ProviderResponse,
  ToolDefinition,
} from "./types.js";

function toOpenAIMessages(messages: AgentMessage[]): OpenAI.Chat.ChatCompletionMessageParam[] {
  return messages.map((m) => {
    if (m.role === "system" || m.role === "user") {
      return { role: m.role, content: m.content };
    }
    if (m.role === "assistant") {
      return {
        role: "assistant",
        content: m.content,
        tool_calls: m.toolCalls?.map((tc) => ({
          id: tc.id,
          type: "function" as const,
          function: { name: tc.name, arguments: tc.arguments },
        })),
      };
    }
    // tool (role === "tool")
    const toolMsg = m as import("./types.js").ToolResultMessage;
    return {
      role: "tool",
      tool_call_id: toolMsg.toolCallId,
      content: toolMsg.content,
    };
  });
}

function toOpenAITools(tools: ToolDefinition[]): OpenAI.Chat.ChatCompletionTool[] {
  return tools.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}

export interface ProviderConfig {
  name: string;
  baseURL: string;
  apiKey: string;
  model: string;
}

export function createOpenAICompatProvider(cfg: ProviderConfig): LLMProvider {
  const client = new OpenAI({ baseURL: cfg.baseURL, apiKey: cfg.apiKey });

  return {
    name: cfg.name,
    async chat(messages, tools): Promise<ProviderResponse> {
      const resp = await client.chat.completions.create({
        model: cfg.model,
        messages: toOpenAIMessages(messages),
        tools: tools.length > 0 ? toOpenAITools(tools) : undefined,
      });

      const choice = resp.choices[0];
      const msg = choice.message;

      const toolCalls = (msg.tool_calls ?? []).map((tc) => ({
        id: tc.id,
        name: tc.function.name,
        arguments: tc.function.arguments,
      }));

      let stopReason: ProviderResponse["stopReason"] = "stop";
      if (choice.finish_reason === "tool_calls") stopReason = "tool_calls";
      else if (choice.finish_reason === "length") stopReason = "length";
      else if (toolCalls.length > 0) stopReason = "tool_calls";

      return {
        content: msg.content ?? null,
        toolCalls,
        stopReason,
      };
    },
  };
}

// Builds a provider from env vars, honoring AGENT_PROVIDER=relay|deepseek
export function createProviderFromEnv(): LLMProvider {
  const which = (process.env.AGENT_PROVIDER ?? "relay").toLowerCase();

  if (which === "deepseek") {
    return createOpenAICompatProvider({
      name: "deepseek",
      baseURL: process.env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com",
      apiKey: requireEnv("DEEPSEEK_API_KEY"),
      model: process.env.DEEPSEEK_MODEL ?? "deepseek-chat",
    });
  }

  // default: company relay
  return createOpenAICompatProvider({
    name: "relay",
    baseURL: process.env.RELAY_BASE_URL ?? "http://192.168.11.233:23000/v1",
    apiKey: requireEnv("RELAY_API_KEY"),
    model: process.env.RELAY_MODEL ?? "gpt-6.1-sol",
  });
}

function requireEnv(key: string): string {
  const v = process.env[key];
  if (!v || v.startsWith("__SET_")) {
    throw new Error(`Missing or placeholder env var: ${key}. Set it in .env.`);
  }
  return v;
}
