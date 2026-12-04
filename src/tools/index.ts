import type { ToolDefinition } from "../types.js";
import { readFileTool } from "./readFile.js";
import { writeFileTool } from "./writeFile.js";
import { runShellTool } from "./runShell.js";

// 内置工具注册表，cli.ts 启动时直接用这个数组
export const builtinTools: ToolDefinition[] = [readFileTool, writeFileTool, runShellTool];

export function findTool(tools: ToolDefinition[], name: string): ToolDefinition | undefined {
  return tools.find((t) => t.name === name);
}
