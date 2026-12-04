// agent 循环的核心类型定义。刻意保持精简（参考 pi 的极简核心设计思路）。

export type Role = "system" | "user" | "assistant" | "tool";

export interface ToolCall {
  id: string;
  name: string;
  arguments: string; // provider 原样返回的 JSON 字符串
}

/**
 * 工具错误的分类，供模型据此决定怎么纠错：
 * - "validation"：参数不对（缺字段、类型错、路径不存在等）——模型应该改参数重试
 * - "execution"：工具本身执行失败（命令报错、磁盘满等）——模型该考虑换个方法，而不是原样重试
 */
export type ToolErrorKind = "validation" | "execution";

export class ToolError extends Error {
  kind: ToolErrorKind;
  /** 仅 execution 类错误适用：底层命令/进程的退出码（如果有） */
  exitCode?: number;

  constructor(message: string, kind: ToolErrorKind, exitCode?: number) {
    super(message);
    this.name = "ToolError";
    this.kind = kind;
    this.exitCode = exitCode;
  }
}

export interface AssistantMessage {
  role: "assistant";
  content: string | null;
  toolCalls?: ToolCall[];
}

export interface ToolResultMessage {
  role: "tool";
  toolCallId: string;
  toolName: string;
  content: string;
  isError: boolean;
  /** 仅当 isError 为 true 时有意义；来自 ToolError.kind，未分类的错误留空 */
  errorKind?: ToolErrorKind;
}

export interface SimpleMessage {
  role: "system" | "user";
  content: string;
}

export type AgentMessage = SimpleMessage | AssistantMessage | ToolResultMessage;

// 工具参数定义（JSON Schema 的一个子集，够 OpenAI function calling 用）
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
  // 执行函数：接收解析后的参数，返回纯文本结果。
  // 这里抛出的错误会被 loop 捕获并转成一条错误类型的 ToolResultMessage。
  // 推荐抛 ToolError（带 kind 分类），而不是裸 Error。
  execute: (args: Record<string, unknown>) => Promise<string>;
}

/** 一次模型调用的 token 用量，用于统计和成本观测 */
export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ProviderResponse {
  content: string | null;
  toolCalls: ToolCall[];
  stopReason: "tool_calls" | "stop" | "length" | "error";
  /** provider 未返回用量信息时为 undefined（比如某些网关不透出 usage 字段） */
  usage?: TokenUsage;
}

export interface LLMProvider {
  name: string;
  chat: (messages: AgentMessage[], tools: ToolDefinition[]) => Promise<ProviderResponse>;
}
