import { readFile } from "node:fs/promises";
import { ToolError, type ToolDefinition } from "../types.js";

const MAX_CHARS = 20000; // 防止超大文件直接把 context 塞爆

export const readFileTool: ToolDefinition = {
  name: "read_file",
  description: "从磁盘读取一个文本文件。最多返回 20000 字符；超长文件会被截断并附带提示。",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: "要读取的文件路径（绝对或相对路径）。" },
    },
    required: ["path"],
  },
  async execute(args) {
    const path = String(args.path ?? "");
    if (!path) throw new ToolError("path 参数是必填的", "validation");

    try {
      const content = await readFile(path, "utf-8");
      if (content.length > MAX_CHARS) {
        return content.slice(0, MAX_CHARS) + `\n...[已截断，文件共 ${content.length} 字符]`;
      }
      return content;
    } catch (err) {
      const e = err as NodeJS.ErrnoException;
      if (e.code === "ENOENT") throw new ToolError(`文件不存在: ${path}`, "validation");
      if (e.code === "EISDIR") throw new ToolError(`路径是一个目录，不是文件: ${path}`, "validation");
      throw new ToolError(`读取文件失败: ${e.message}`, "execution");
    }
  },
};
