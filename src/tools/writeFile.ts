import { writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { ToolDefinition } from "../types.js";

export const writeFileTool: ToolDefinition = {
  name: "write_file",
  description: "Write text content to a file, overwriting it entirely. Creates parent directories if needed.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: "Absolute or relative file path to write." },
      content: { type: "string", description: "Full text content to write." },
    },
    required: ["path", "content"],
  },
  async execute(args) {
    const path = String(args.path ?? "");
    const content = String(args.content ?? "");
    if (!path) throw new Error("path is required");
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, "utf-8");
    return `Wrote ${content.length} chars to ${path}`;
  },
};
