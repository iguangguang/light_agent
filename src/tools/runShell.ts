import { exec } from "node:child_process";
import { promisify } from "node:util";
import type { ToolDefinition } from "../types.js";

const execAsync = promisify(exec);

const TIMEOUT_MS = 30_000;
const MAX_OUTPUT_CHARS = 10_000;

export const runShellTool: ToolDefinition = {
  name: "run_shell",
  description: "Run a shell command and return its stdout/stderr. 30s timeout. Use with care: this executes on the host with the current user's permissions.",
  parameters: {
    type: "object",
    properties: {
      command: { type: "string", description: "The shell command to run." },
    },
    required: ["command"],
  },
  async execute(args) {
    const command = String(args.command ?? "");
    if (!command) throw new Error("command is required");

    try {
      const { stdout, stderr } = await execAsync(command, {
        timeout: TIMEOUT_MS,
        maxBuffer: 10 * 1024 * 1024,
      });
      const combined = [stdout, stderr].filter(Boolean).join("\n--- stderr ---\n");
      const out = combined || "(no output)";
      return out.length > MAX_OUTPUT_CHARS
        ? out.slice(0, MAX_OUTPUT_CHARS) + "\n...[truncated]"
        : out;
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string; message: string };
      const detail = [e.stdout, e.stderr].filter(Boolean).join("\n") || e.message;
      // Return as a string, not a throw: the loop will mark it as an error
      // tool result either way, but this keeps stdout/stderr visible.
      throw new Error(detail.slice(0, MAX_OUTPUT_CHARS));
    }
  },
};
