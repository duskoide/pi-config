// auto-check: after every successful edit/write, run a fast checker on the file and append
// the result to the tool output, so a wrong guess (undefined name, syntax error, shell
// quoting bug) is caught in the same turn instead of after the user runs it.
//
// Python: ruff (E9,F63,F7,F82: syntax errors, undefined names, broken comparisons)
// Shell:  bash -n, then shellcheck (info level: catches unquoted variables)
// JS:     node --check
// JSON:   parse
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { extname, isAbsolute, join, relative, resolve } from "node:path";

const MAX_CHARS = 1500;
const TIMEOUT_MS = 15000;
const PRIVATE_RUFF = resolve(homedir(), ".pi/profiles/inkling/tools/venv/bin/ruff");

type Run = { code: number; out: string };

function run(cmd: string, args: string[], cwd: string): Promise<Run> {
  return new Promise((done) => {
    execFile(cmd, args, { cwd, timeout: TIMEOUT_MS, maxBuffer: 1 << 20 }, (err, stdout, stderr) => {
      const out = `${stdout ?? ""}${stderr ?? ""}`.trim();
      const code = err ? (typeof (err as any).code === "number" ? (err as any).code : 127) : 0;
      done({ code, out });
    });
  });
}

function which(name: string): string | null {
  for (const dir of (process.env.PATH ?? "").split(":")) {
    const p = resolve(dir || ".", name);
    if (existsSync(p)) return p;
  }
  return null;
}

function isShell(file: string): boolean {
  const ext = extname(file);
  if (ext === ".sh" || ext === ".bash") return true;
  if (ext !== "") return false;
  try {
    const head = readFileSync(file, "utf8").slice(0, 80);
    return /^#!.*\b(ba)?sh\b/.test(head);
  } catch {
    return false;
  }
}

// Returns null when the file type has no checker; otherwise a one-paragraph report.
async function check(file: string, cwd: string): Promise<string | null> {
  const ext = extname(file);
  if (ext === ".py") {
    const ruff = existsSync(PRIVATE_RUFF) ? PRIVATE_RUFF : which("ruff");
    if (!ruff) return null;
    const r = await run(ruff, ["check", "--isolated", "--no-cache", "--select", "E9,F63,F7,F82",
      "--output-format", "concise", file], cwd);
    return r.code === 0 ? "OK (ruff: no syntax errors or undefined names)" : `ruff found problems:\n${r.out}`;
  }
  if (isShell(file)) {
    const syn = await run("bash", ["-n", file], cwd);
    if (syn.code !== 0) return `bash -n (syntax) failed:\n${syn.out}`;
    const sc = which("shellcheck");
    if (!sc) return "OK (bash -n)";
    const r = await run(sc, ["-S", "info", "-f", "gcc", file], cwd);
    return r.code === 0 ? "OK (bash -n, shellcheck)" : `shellcheck found problems:\n${r.out}`;
  }
  if (ext === ".js" || ext === ".mjs" || ext === ".cjs") {
    const r = await run(process.execPath, ["--check", file], cwd);
    return r.code === 0 ? "OK (node --check)" : `node --check failed:\n${r.out}`;
  }
  if (ext === ".json") {
    try {
      JSON.parse(readFileSync(file, "utf8"));
      return "OK (valid JSON)";
    } catch (e) {
      return `invalid JSON: ${(e as Error).message}`;
    }
  }
  return null;
}

// Files a bash command changed: anything under cwd with a checkable extension whose mtime is
// after the command started. Bounded walk so a large repo cannot stall the turn.
const SKIP_DIRS = new Set([".git", "node_modules", ".venv", "venv", "__pycache__", ".mypy_cache",
  ".ruff_cache", ".pytest_cache", "dist", "build", ".tox", "target"]);
const CHECKABLE = new Set([".py", ".sh", ".bash", ".js", ".mjs", ".cjs", ".json"]);
const MAX_WALK = 3000;
const MAX_BASH_FILES = 4;

function changedSince(root: string, since: number): string[] {
  const out: string[] = [];
  let seen = 0;
  const walk = (dir: string, depth: number) => {
    if (depth > 6 || seen > MAX_WALK) return;
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (++seen > MAX_WALK) return;
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name) && !e.name.startsWith(".")) walk(p, depth + 1);
      } else if (e.isFile() && CHECKABLE.has(extname(e.name))) {
        try {
          if (statSync(p).mtimeMs >= since) out.push(p);
        } catch {}
      }
    }
  };
  walk(root, 0);
  return out;
}

function clip(s: string): string {
  return s.length > MAX_CHARS ? s.slice(0, MAX_CHARS) + "\n…(truncated)" : s;
}

export default function (pi: ExtensionAPI) {
  const bashStart = new Map<string, number>();

  pi.on("tool_call", (event) => {
    if (event.toolName === "bash") bashStart.set(event.toolCallId, Date.now() - 1000);
  });

  pi.on("tool_result", async (event, ctx) => {
    if (event.toolName === "bash") {
      const since = bashStart.get(event.toolCallId);
      bashStart.delete(event.toolCallId);
      if (since === undefined) return;
      const files = changedSince(ctx.cwd, since).slice(0, MAX_BASH_FILES);
      const reports: string[] = [];
      for (const f of files) {
        let r: string | null = null;
        try {
          r = await check(f, ctx.cwd);
        } catch {}
        // After bash, only speak up about problems: an "OK" per command would be noise.
        if (r && !r.startsWith("OK")) reports.push(`[auto-check] ${relative(ctx.cwd, f)} (changed by this command): ${r}`);
      }
      if (!reports.length) return;
      return {
        content: [...(event.content ?? []), { type: "text", text: "\n" + clip(reports.join("\n")) }],
        structuredContent: event.structuredContent,
      };
    }

    if ((event.toolName !== "edit" && event.toolName !== "write") || event.isError) return;
    const raw = (event.input as { path?: string } | undefined)?.path;
    if (!raw) return;
    const file = isAbsolute(raw) ? raw : resolve(ctx.cwd, raw);
    if (!existsSync(file)) return;
    let report: string | null;
    try {
      report = await check(file, ctx.cwd);
    } catch {
      return;
    }
    if (!report) return;
    return {
      content: [...(event.content ?? []), { type: "text", text: `\n[auto-check] ${raw}: ${clip(report)}` }],
      structuredContent: event.structuredContent,
    };
  });
}
