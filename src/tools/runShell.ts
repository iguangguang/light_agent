import { exec } from "node:child_process";
import { promisify } from "node:util";
import { ToolError, type ToolDefinition } from "../types.js";

const execAsync = promisify(exec);

const TIMEOUT_MS = 30_000;
const MAX_OUTPUT_CHARS = 10_000;

export const runShellTool: ToolDefinition = {
  name: "run_shell",
  description:
    "执行一条 shell 命令，返回 stdout/stderr。超时 30 秒。注意：命令以当前用户权限在主机上执行，请谨慎使用。",
  parameters: {
    type: "object",
    properties: {
      command: { type: "string", description: "要执行的 shell 命令。" },
    },
    required: ["command"],
  },
  async execute(args) {
    const command = String(args.command ?? "");
    if (!command) throw new ToolError("command 参数是必填的", "validation");

    try {
      const { stdout, stderr } = await execAsync(command, {
        timeout: TIMEOUT_MS,
        maxBuffer: 10 * 1024 * 1024,
      });
      const combined = [stdout, stderr].filter(Boolean).join("\n--- stderr ---\n");
      const out = combined || "(无输出)";
      const result =
        out.length > MAX_OUTPUT_CHARS ? out.slice(0, MAX_OUTPUT_CHARS) + "\n...[已截断]" : out;
      return `[exit code: 0]\n${result}`;
    } catch (err) {
      // promisify(exec) 失败时，err 上会带 code/signal/stdout/stderr（Node child_process 的约定）
      const e = err as {
        code?: number;
        signal?: string;
        stdout?: string;
        stderr?: string;
        message: string;
      };
      const detail = [e.stdout, e.stderr].filter(Boolean).join("\n") || e.message;
      const truncated =
        detail.length > MAX_OUTPUT_CHARS ? detail.slice(0, MAX_OUTPUT_CHARS) + "\n...[已截断]" : detail;

      if (e.signal === "SIGTERM" && e.code === undefined) {
        // timeout 触发时通常是这个信号，而不是普通的非零退出码
        throw new ToolError(`命令超时（超过 ${TIMEOUT_MS / 1000}s 被终止）\n${truncated}`, "execution");
      }

      const exitCode = typeof e.code === "number" ? e.code : undefined;
      throw new ToolError(`[exit code: ${exitCode ?? "unknown"}]\n${truncated}`, "execution", exitCode);
    }
  },
};
