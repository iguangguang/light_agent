import { readFile } from "node:fs/promises";
import type { ToolDefinition } from "../types.js";

const MAX_CHARS = 20000; // guard against blowing up context with huge files

export const readFileTool: ToolDefinition = {
  name: "read_file",
  description: "Read a text file from disk. Returns up to 20000 characters; longer files are truncated with a note.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: "Absolute or relative file path to read." },
    },
    required: ["path"],
  },
  async execute(args) {
    const path = String(args.path ?? "");
    if (!path) throw new Error("path is required");
    const content = await readFile(path, "utf-8");
    if (content.length > MAX_CHARS) {
      return content.slice(0, MAX_CHARS) + `\n...[truncated, file has ${content.length} chars total]`;
    }
    return content;
  },
};
