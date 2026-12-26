import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";

const HARNESSES = ["antigravity", "claude_code", "codex"] as const;

export type Harness = (typeof HARNESSES)[number];

export const MAX_RULE_BYTES = 24_000;

const PROTECTED_BASENAMES: ReadonlySet<string> = new Set(["AGENTS.md", "GEMINI.md", "CLAUDE.md"]);
const PROTECTED_RULES_PATH = /(?:^|\/)(?:\.agents|\.agent|_agents|_agent)\/rules\/[^/]+\.md$/;

type JsonRecord = Record<string, unknown>;

interface IEditOperation {
  target: string;
  replacement: string;
}

interface IEditSpan {
  start: number;
  end: number;
  replacement: string;
}

export interface ISizeEvaluation {
  filePath: string;
  oldBytes: number | undefined;
  newBytes: number;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(record: JsonRecord, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

function readCwd(input: JsonRecord): string | undefined {
  const cwd = readString(input, "cwd");
  if (cwd) return cwd;
  if (Array.isArray(input.workspacePaths)) {
    const workspace = input.workspacePaths.find((entry): entry is string => typeof entry === "string" && entry !== "");
    if (workspace) return workspace;
  }
  return undefined;
}

function resolveTargetPath(filePath: string, cwd: string | undefined): string {
  return cwd ? resolve(cwd, filePath) : filePath;
}

export function parseHarness(value: string | undefined): Harness | undefined {
  return HARNESSES.find((harness) => harness === value);
}

export function isProtectedRuleFile(filePath: string): boolean {
  const normalized = filePath.replaceAll("\\", "/");
  if (!normalized) return false;
  return PROTECTED_BASENAMES.has(basename(normalized)) || PROTECTED_RULES_PATH.test(normalized);
}

async function readExistingFile(filePath: string): Promise<Buffer | null> {
  try {
    return await readFile(filePath);
  } catch {
    return null;
  }
}

function parseAntigravityEdits(args: JsonRecord): IEditOperation[] | null {
  if (args.Edits !== undefined) {
    if (!Array.isArray(args.Edits) || args.Edits.length === 0) return null;
    const edits: IEditOperation[] = [];
    for (const item of args.Edits) {
      if (!isRecord(item)) return null;
      const target = readString(item, "Target");
      const replacement = readString(item, "Replacement");
      if (!target || replacement === undefined) return null;
      edits.push({ target, replacement });
    }
    return edits;
  }
  const target = readString(args, "Target");
  const replacement = readString(args, "Replacement");
  if (!target || replacement === undefined) return null;
  return [{ target, replacement }];
}

function applyAntigravityEdits(existingText: string, edits: IEditOperation[]): string | null {
  const spans: IEditSpan[] = [];
  for (const { target, replacement } of edits) {
    let searchFrom = 0;
    let matchCount = 0;
    while (searchFrom <= existingText.length) {
      const matchIndex = existingText.indexOf(target, searchFrom);
      if (matchIndex === -1) break;
      spans.push({ start: matchIndex, end: matchIndex + target.length, replacement });
      searchFrom = matchIndex + target.length;
      matchCount += 1;
    }
    if (matchCount === 0) return null;
  }
  spans.sort((left, right) => left.start - right.start);
  for (let index = 1; index < spans.length; index += 1) {
    if (spans[index - 1].end > spans[index].start) return null;
  }
  let result = "";
  let cursor = 0;
  for (const span of spans) {
    result += existingText.slice(cursor, span.start) + span.replacement;
    cursor = span.end;
  }
  return result + existingText.slice(cursor);
}

function applyClaudeEdit(text: string, oldString: string, newString: string, isReplaceAll: boolean): string | null {
  const firstIndex = text.indexOf(oldString);
  if (firstIndex === -1) return null;
  if (isReplaceAll) return text.split(oldString).join(newString);
  return text.slice(0, firstIndex) + newString + text.slice(firstIndex + oldString.length);
}

async function evaluateAntigravity(input: JsonRecord): Promise<ISizeEvaluation | null> {
  const toolCall = isRecord(input.toolCall) ? input.toolCall : null;
  if (!toolCall) return null;
  const toolName = readString(toolCall, "name");
  const args = isRecord(toolCall.args) ? toolCall.args : null;
  if (!args || (toolName !== "write_file" && toolName !== "edit_file")) return null;

  const rawPath = readString(args, "Path");
  if (!rawPath) return null;
  const filePath = resolveTargetPath(rawPath, readCwd(input));
  if (!isProtectedRuleFile(filePath)) return null;

  if (toolName === "write_file") {
    const content = readString(args, "Content");
    if (content === undefined) return null;
    const existing = await readExistingFile(filePath);
    const oldBytes = existing?.byteLength;
    const contentBytes = Buffer.byteLength(content, "utf8");
    const newBytes = args.Append === true ? (oldBytes ?? 0) + contentBytes : contentBytes;
    return { filePath, oldBytes, newBytes };
  }

  const existing = await readExistingFile(filePath);
  if (!existing) return null;
  const edits = parseAntigravityEdits(args);
  if (!edits) return null;
  const nextText = applyAntigravityEdits(existing.toString("utf8"), edits);
  if (nextText === null) return null;
  return { filePath, oldBytes: existing.byteLength, newBytes: Buffer.byteLength(nextText, "utf8") };
}

async function evaluateClaudeCode(input: JsonRecord): Promise<ISizeEvaluation | null> {
  const toolName = readString(input, "tool_name");
  const toolInput = isRecord(input.tool_input) ? input.tool_input : null;
  if (!toolInput || (toolName !== "Write" && toolName !== "Edit" && toolName !== "MultiEdit")) return null;

  const rawPath = readString(toolInput, "file_path");
  if (!rawPath) return null;
  const filePath = resolveTargetPath(rawPath, readCwd(input));
  if (!isProtectedRuleFile(filePath)) return null;

  if (toolName === "Write") {
    const content = readString(toolInput, "content");
    if (content === undefined) return null;
    const existing = await readExistingFile(filePath);
    return { filePath, oldBytes: existing?.byteLength, newBytes: Buffer.byteLength(content, "utf8") };
  }

  const existing = await readExistingFile(filePath);
  if (!existing) return null;

  if (toolName === "Edit") {
    const oldString = readString(toolInput, "old_string");
    const newString = readString(toolInput, "new_string");
    if (!oldString || newString === undefined) return null;
    const nextText = applyClaudeEdit(existing.toString("utf8"), oldString, newString, toolInput.replace_all === true);
    if (nextText === null) return null;
    return { filePath, oldBytes: existing.byteLength, newBytes: Buffer.byteLength(nextText, "utf8") };
  }

  if (!Array.isArray(toolInput.edits) || toolInput.edits.length === 0) return null;
  let currentText = existing.toString("utf8");
  for (const item of toolInput.edits) {
    if (!isRecord(item)) return null;
    const oldString = readString(item, "old_string");
    const newString = readString(item, "new_string");
    if (!oldString || newString === undefined) return null;
    const nextText = applyClaudeEdit(currentText, oldString, newString, item.replace_all === true);
    if (nextText === null) return null;
    currentText = nextText;
  }
  return { filePath, oldBytes: existing.byteLength, newBytes: Buffer.byteLength(currentText, "utf8") };
}

type PatchHunk =
  | { kind: "add"; path: string; contents: string }
  | { kind: "delete"; path: string }
  | { kind: "update"; path: string; movePath?: string; hasChanges: boolean; addedBytes: number; removedBytes: number };

const PATCH_BEGIN = "*** Begin Patch";
const PATCH_END = "*** End Patch";
const PATCH_ENV = "*** Environment ID: ";
const PATCH_ADD = "*** Add File: ";
const PATCH_DELETE = "*** Delete File: ";
const PATCH_UPDATE = "*** Update File: ";
const PATCH_MOVE = "*** Move to: ";
const PATCH_EOF = "*** End of File";

export function parseApplyPatchHunks(patchText: string): PatchHunk[] {
  const lines = patchText.replaceAll("\r\n", "\n").split("\n");
  const hunks: PatchHunk[] = [];
  let index = 0;

  while (index < lines.length && lines[index].trim() !== PATCH_BEGIN) index += 1;
  if (index >= lines.length) return [];
  index += 1;
  if (index < lines.length && lines[index].trim().startsWith(PATCH_ENV)) index += 1;

  while (index < lines.length) {
    const trimmed = lines[index].trim();
    if (trimmed === PATCH_END) break;
    if (trimmed.startsWith(PATCH_ADD)) {
      const path = trimmed.slice(PATCH_ADD.length).trim();
      index += 1;
      const addedLines: string[] = [];
      while (index < lines.length && !lines[index].trim().startsWith("*** ")) {
        if (lines[index].startsWith("+")) addedLines.push(lines[index].slice(1));
        index += 1;
      }
      if (path) {
        const contents = addedLines.length === 0 ? "" : `${addedLines.join("\n")}\n`;
        hunks.push({ kind: "add", path, contents });
      }
      continue;
    }
    if (trimmed.startsWith(PATCH_DELETE)) {
      const path = trimmed.slice(PATCH_DELETE.length).trim();
      if (path) hunks.push({ kind: "delete", path });
      index += 1;
      continue;
    }
    if (trimmed.startsWith(PATCH_UPDATE)) {
      const path = trimmed.slice(PATCH_UPDATE.length).trim();
      index += 1;
      let movePath: string | undefined;
      if (index < lines.length && lines[index].trim().startsWith(PATCH_MOVE)) {
        const candidate = lines[index].trim().slice(PATCH_MOVE.length).trim();
        if (candidate) movePath = candidate;
        index += 1;
      }
      let hasChanges = false;
      let addedBytes = 0;
      let removedBytes = 0;
      while (index < lines.length) {
        const line = lines[index];
        const lineTrimmed = line.trim();
        if (lineTrimmed === PATCH_EOF) {
          index += 1;
          continue;
        }
        if (lineTrimmed.startsWith("*** ")) break;
        if (line.startsWith("+")) {
          hasChanges = true;
          addedBytes += Buffer.byteLength(line.slice(1), "utf8") + 1;
        } else if (line.startsWith("-")) {
          hasChanges = true;
          removedBytes += Buffer.byteLength(line.slice(1), "utf8") + 1;
        }
        index += 1;
      }
      if (path) hunks.push({ kind: "update", path, movePath, hasChanges, addedBytes, removedBytes });
      continue;
    }
    index += 1;
  }

  return hunks;
}

async function evaluateCodex(input: JsonRecord): Promise<ISizeEvaluation[]> {
  const toolName = readString(input, "tool_name");
  const toolInput = isRecord(input.tool_input) ? input.tool_input : null;
  if (toolName !== "apply_patch" || !toolInput) return [];
  const command = readString(toolInput, "command");
  if (!command) return [];

  const cwd = readCwd(input);
  const evaluations: ISizeEvaluation[] = [];
  for (const hunk of parseApplyPatchHunks(command)) {
    if (hunk.kind === "delete") continue;
    if (hunk.kind === "add") {
      const filePath = resolveTargetPath(hunk.path, cwd);
      if (!isProtectedRuleFile(filePath)) continue;
      const existing = await readExistingFile(filePath);
      evaluations.push({
        filePath,
        oldBytes: existing?.byteLength,
        newBytes: Buffer.byteLength(hunk.contents, "utf8"),
      });
      continue;
    }
    const sourcePath = resolveTargetPath(hunk.path, cwd);
    const targetPath = hunk.movePath ? resolveTargetPath(hunk.movePath, cwd) : sourcePath;
    if (!isProtectedRuleFile(targetPath)) continue;
    const sourceExisting = await readExistingFile(sourcePath);
    if (!sourceExisting) continue;
    const destExisting = hunk.movePath ? await readExistingFile(targetPath) : sourceExisting;
    let newBytes = sourceExisting.byteLength;
    if (hunk.hasChanges) {
      const needsTrailingNewline =
        sourceExisting.byteLength > 0 && sourceExisting[sourceExisting.byteLength - 1] !== 0x0a;
      const normalizedSourceBytes = sourceExisting.byteLength + (needsTrailingNewline ? 1 : 0);
      newBytes = Math.max(0, normalizedSourceBytes + hunk.addedBytes - hunk.removedBytes);
    }
    evaluations.push({ filePath: targetPath, oldBytes: destExisting?.byteLength, newBytes });
  }
  return evaluations;
}

export function getDenyReason(evaluation: ISizeEvaluation): string | null {
  const { filePath, oldBytes, newBytes } = evaluation;
  if (newBytes <= MAX_RULE_BYTES) return null;
  if (oldBytes !== undefined && oldBytes > MAX_RULE_BYTES && newBytes < oldBytes) return null;

  const previousBytes = oldBytes ?? 0;
  const isOversized = oldBytes !== undefined && oldBytes > MAX_RULE_BYTES;
  const ratchetNote = isOversized ? "; oversized rule files may only shrink" : "";
  return (
    `Blocked: ${basename(filePath)} would be ${newBytes} bytes ` +
    `(${previousBytes} -> ${newBytes} bytes; cap 24,000 bytes${ratchetNote}). ` +
    "Move subfolder rules into nested AGENTS.md files, extract deep specs and runbooks into linked " +
    "docs/internal/ docs, and strip non-standing change dumps."
  );
}

function formatOutput(harness: Harness, denyReason: string | null): string {
  if (harness === "antigravity") {
    return denyReason === null
      ? JSON.stringify({ decision: "allow" })
      : JSON.stringify({ decision: "deny", reason: denyReason });
  }
  if (denyReason === null) return "";
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: denyReason,
    },
  });
}

export async function runGuard(harness: Harness, input: unknown): Promise<string> {
  if (!isRecord(input)) throw new Error("Hook input must be a JSON object");
  const evaluations =
    harness === "antigravity"
      ? [await evaluateAntigravity(input)].filter((item): item is ISizeEvaluation => item !== null)
      : harness === "claude_code"
        ? [await evaluateClaudeCode(input)].filter((item): item is ISizeEvaluation => item !== null)
        : await evaluateCodex(input);
  let denyReason: string | null = null;
  for (const evaluation of evaluations) {
    denyReason = getDenyReason(evaluation);
    if (denyReason !== null) break;
  }
  return formatOutput(harness, denyReason);
}

if (import.meta.main) {
  const harness = parseHarness(process.argv[2]);
  try {
    if (!harness) throw new Error(`Usage: guardRuleSize.ts <${HARNESSES.join("|")}>`);
    const output = await runGuard(harness, await Bun.stdin.json());
    if (output) console.log(output);
  } catch (error) {
    console.error(`rule-size guard: ${error instanceof Error ? error.message : String(error)}`);
    if (harness === "antigravity") console.log(JSON.stringify({ decision: "allow" }));
    else process.exitCode = 1;
  }
}
