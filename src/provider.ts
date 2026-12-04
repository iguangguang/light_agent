// OpenAI 兼容协议的 provider 适配层。公司中转（gpt-6.1-sol，走 /v1）
// 和 DeepSeek（deepseek-chat）都说同一套 chat completions + tool_calls
// 协议，所以共用这一份实现。

import OpenAI from "openai";
import type {
  AgentMessage,
  LLMProvider,
  ProviderResponse,
  ToolDefinition,
} from "./types.js";

/** 网关偶发性错误（503/429/网络超时等）值得重试一次；参数错误、认证失败不重试 */
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const MAX_RETRIES = 1; // 失败后只重试一次，避免无限重试刷爆额度或卡死
const RETRY_DELAY_MS = 1500;

function isRetryableError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (typeof status === "number") return RETRYABLE_STATUS.has(status);
  // 网络层错误（连接被拒、超时等）没有 status，但同样值得重试一次
  const code = (err as { code?: string })?.code;
  return code === "ECONNRESET" || code === "ETIMEDOUT" || code === "ECONNREFUSED";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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
    // role === "tool" 的情况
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
      let lastErr: unknown;

      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        try {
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
            usage: resp.usage
              ? {
                  promptTokens: resp.usage.prompt_tokens,
                  completionTokens: resp.usage.completion_tokens,
                  totalTokens: resp.usage.total_tokens,
                }
              : undefined,
          };
        } catch (err) {
          lastErr = err;
          if (attempt < MAX_RETRIES && isRetryableError(err)) {
            console.warn(
              `[${cfg.name}] 调用失败（可重试），${RETRY_DELAY_MS}ms 后重试一次: ${(err as Error).message}`,
            );
            await sleep(RETRY_DELAY_MS);
            continue;
          }
          throw err;
        }
      }

      // 理论上不会走到这里（循环内部总会 return 或 throw），仅为类型完整性兜底
      throw lastErr;
    },
  };
}

// 根据环境变量构造 provider，AGENT_PROVIDER=relay|deepseek 控制走哪个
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

  // 默认走公司中转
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
    throw new Error(`环境变量缺失或仍是占位值: ${key}。请在 .env 里设置真实值。`);
  }
  return v;
}
