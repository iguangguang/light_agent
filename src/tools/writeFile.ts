import { writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { ToolError, type ToolDefinition } from "../types.js";

export const writeFileTool: ToolDefinition = {
  name: "write_file",
  description: "把文本内容写入一个文件，完全覆盖原内容。如果父目录不存在会自动创建。",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: "要写入的文件路径（绝对或相对路径）。" },
      content: { type: "string", description: "要写入的完整文本内容。" },
    },
    required: ["path", "content"],
  },
  async execute(args) {
    const path = String(args.path ?? "");
    const content = String(args.content ?? "");
    if (!path) throw new ToolError("path 参数是必填的", "validation");

    try {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, content, "utf-8");
      return `已写入 ${content.length} 字符到 ${path}`;
    } catch (err) {
      const e = err as NodeJS.ErrnoException;
      throw new ToolError(`写入文件失败: ${e.message}`, "execution");
    }
  },
};
