// Core types for the agent loop. Kept intentionally small (pi-style minimal core).

export type Role = "system" | "user" | "assistant" | "tool";

export interface ToolCall {
  id: string;
  name: string;
  arguments: string; // raw JSON string, as returned by the provider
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
}

export interface SimpleMessage {
  role: "system" | "user";
  content: string;
}

export type AgentMessage = SimpleMessage | AssistantMessage | ToolResultMessage;

// JSON-schema-ish tool parameter definition (subset, good enough for OpenAI function calling)
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
  // Execution: receives parsed args, returns a plain string result.
  // Throwing here is caught by the loop and turned into an error ToolResultMessage.
  execute: (args: Record<string, unknown>) => Promise<string>;
}

export interface ProviderResponse {
  content: string | null;
  toolCalls: ToolCall[];
  stopReason: "tool_calls" | "stop" | "length" | "error";
}

export interface LLMProvider {
  name: string;
  chat: (messages: AgentMessage[], tools: ToolDefinition[]) => Promise<ProviderResponse>;
}
