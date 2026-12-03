import { basename } from "node:path";
import { Language, Parser } from "web-tree-sitter";
import type { Node } from "web-tree-sitter";

export type Harness = "claude_code" | "codex";
type Environment = Readonly<Record<string, string | undefined>>;

const HARNESSES: ReadonlySet<string> = new Set(["claude_code", "codex"]);
const ZSH_PARAMETER_FLAGS = /\$\{\([^)]*\)/;
const GUARDED_EXPANSION = /^\$\{[A-Za-z_][A-Za-z0-9_]*:?\?/;
const EXPANSION_NAME = /^\$\{?([A-Za-z_][A-Za-z0-9_]*)/;
const NON_LITERAL_WORD = /[{}*?[\]\\~^#$`]/;
const ESCAPE_IN_DOUBLE_QUOTES = /\\[$`"\\\n]/;
const GLOB = /[*?[]/;
// Codex gives up after this many nested wrappers and treats the command as dangerous.
const MAX_CODEX_DEPTH = 8;
const CODEX_SHELLS: ReadonlySet<string> = new Set(["bash", "sh", "zsh"]);
const CLAUDE_WRAPPERS: ReadonlySet<string> = new Set(["command", "env", "exec", "nohup", "sudo", "time"]);

/** Load the tree-sitter-bash grammar, the one both Claude Code and Codex parse commands with. */
export async function createBashParser(): Promise<Parser> {
  await Parser.init();
  const parser = new Parser();
  parser.setLanguage(await Language.load(Bun.resolveSync("tree-sitter-bash/tree-sitter-bash.wasm", import.meta.dir)));
  return parser;
}

function namedChildren(node: Node): Node[] {
  return node.namedChildren.filter((child): child is Node => child !== null);
}

function* commandNodes(node: Node): Generator<Node> {
  if (node.type === "command") yield node;
  for (const child of namedChildren(node)) yield* commandNodes(child);
}

// Trees live in wasm memory until deleted, so each one is freed once read.
function readTree<T>(parser: Parser, script: string, read: (root: Node) => T | undefined): T | undefined {
  const tree = parser.parse(script);
  if (tree === null) return undefined;
  try {
    return read(tree.rootNode);
  } finally {
    tree.delete();
  }
}

// Codex reads only words whose source spelling is their runtime value, and omits the rest.
function codexLiteralWord(node: Node): string | undefined {
  if (node.type === "word" || node.type === "number") {
    const isLiteral =
      namedChildren(node).length === 0 && !node.text.startsWith("=") && !NON_LITERAL_WORD.test(node.text);
    return isLiteral ? node.text : undefined;
  }
  if (node.type === "string") {
    if (namedChildren(node).some((part) => part.type !== "string_content")) return undefined;
    const content = node.text.slice(1, -1);
    return ESCAPE_IN_DOUBLE_QUOTES.test(content) ? undefined : content;
  }
  if (node.type === "raw_string") return node.text.slice(1, -1);
  if (node.type === "concatenation") {
    const parts = namedChildren(node).map(codexLiteralWord);
    if (parts.some((part) => part === undefined)) return undefined;
    const text = parts.join("");
    return text === "" ? undefined : text;
  }
  return undefined;
}

function codexLiteralCommand(command: Node): string[] | undefined {
  const words: string[] = [];
  let hasName = false;
  for (const child of namedChildren(command)) {
    if (child.type === "command_name") {
      const nameNode = child.namedChild(0);
      const name = nameNode === null ? undefined : codexLiteralWord(nameNode);
      if (name === undefined) return undefined;
      words.push(name);
      hasName = true;
    } else if (hasName) {
      const word = codexLiteralWord(child);
      if (word !== undefined) words.push(word);
    }
  }
  return hasName ? words : undefined;
}

function hasForceOption(args: string[]): boolean {
  const end = args.indexOf("--");
  return (end === -1 ? args : args.slice(0, end)).some(
    (arg) => arg === "--force" || (arg.startsWith("-") && !arg.startsWith("--") && arg.includes("f")),
  );
}

function codexScriptMatch(parser: Parser, script: string, depth: number): string[] | undefined {
  return readTree(parser, script, (root) => {
    if (root.hasError) return undefined;
    for (const command of commandNodes(root)) {
      const words = codexLiteralCommand(command);
      const match = words === undefined ? undefined : codexCommandMatch(parser, words, depth);
      if (match !== undefined) return match;
    }
    return undefined;
  });
}

// Mirrors Codex's dangerous-command check: a forced rm, also behind sudo, env, a trap
// action, or a `bash|sh|zsh -c|-lc` script.
function codexCommandMatch(parser: Parser, words: string[], depth: number): string[] | undefined {
  if (depth > MAX_CODEX_DEPTH) return words;
  const name = basename(words[0] ?? "");
  if (name === "rm") return hasForceOption(words.slice(1)) ? words : undefined;
  if (name === "sudo") return codexCommandMatch(parser, words.slice(1), depth + 1);
  if (name === "env") {
    let index = 1;
    while (index < words.length) {
      const word = words[index] ?? "";
      if (word === "--") {
        index += 1;
        break;
      }
      const isAssignment = /^[^-=][^=]*=/.test(word);
      if (word !== "-i" && word !== "--ignore-environment" && !isAssignment) break;
      index += 1;
    }
    return codexCommandMatch(parser, words.slice(index), depth + 1);
  }
  if (name === "trap") {
    const action = words[1] === "--" ? words[2] : words[1];
    if (action === undefined || action.startsWith("-")) return undefined;
    return codexScriptMatch(parser, action, depth + 1);
  }
  const [shell, option, script] = words;
  if (words.length === 3 && CODEX_SHELLS.has(basename(shell ?? "")) && (option === "-c" || option === "-lc")) {
    return script === undefined ? undefined : codexScriptMatch(parser, script, depth + 1);
  }
  return undefined;
}

/** Why Codex would ask before running this command, if it would. */
export function findCodexPrompt(parser: Parser, command: string): string | undefined {
  const words = codexScriptMatch(parser, command, 1);
  if (words === undefined) return undefined;
  return (
    `Codex asks for approval before any rm with -f or --force (\`${words.join(" ")}\`), including inside trap, ` +
    "sudo, env and sh -c. Drop the flag: `rm -r -- <path>` removes a directory tree, and " +
    "`[ ! -e <path> ] || rm -r -- <path>` handles a path that may be missing. Make a read-only tree writable " +
    "first with `chmod -R u+w -- <path>`."
  );
}

// One shell word. tree-sitter-bash splits some words into adjacent arguments, such as
// `$C/$d/*.png` into `$C/` and `$d/*.png`, so arguments with no space between them are joined.
interface ITarget {
  parts: Node[];
  text: string;
}

function joinAdjacent(nodes: Node[]): ITarget[] {
  const targets: ITarget[] = [];
  let previous: Node | undefined;
  for (const node of nodes) {
    const current = targets.at(-1);
    if (current !== undefined && previous !== undefined && node.startIndex === previous.endIndex) {
      current.parts.push(node);
      current.text += node.text;
    } else {
      targets.push({ parts: [node], text: node.text });
    }
    previous = node;
  }
  return targets;
}

// The rm targets of a simple command, after Claude-style wrappers and option words.
function rmTargets(command: Node): ITarget[] {
  const parts = namedChildren(command).filter(
    (child) => child.type !== "variable_assignment" && !child.type.endsWith("redirect"),
  );
  let index = 0;
  while (CLAUDE_WRAPPERS.has(basename(parts[index]?.text ?? ""))) {
    index += 1;
    while (/^-|^[A-Za-z_][A-Za-z0-9_]*=/.test(parts[index]?.text ?? "")) index += 1;
  }
  if (basename(parts[index]?.text ?? "") !== "rm") return [];
  const targets: ITarget[] = [];
  let hasOptionsEnded = false;
  for (const word of joinAdjacent(parts.slice(index + 1))) {
    if (!hasOptionsEnded && word.text === "--") {
      hasOptionsEnded = true;
    } else if (hasOptionsEnded || !(word.parts[0]?.type === "word" && word.text.startsWith("-"))) {
      targets.push(word);
    }
  }
  return targets;
}

function leadingExpansion(node: Node | undefined): Node | undefined {
  const first = node?.type === "concatenation" || node?.type === "string" ? namedChildren(node)[0] : node;
  if (first === undefined) return undefined;
  if (first.type === "string") return leadingExpansion(first);
  return ["simple_expansion", "expansion", "command_substitution"].includes(first.type) ? first : undefined;
}

// Unquoted glob characters: quoted text does not glob.
function hasGlob(node: Node): boolean {
  if (node.type === "word") return GLOB.test(node.text);
  return node.type === "concatenation" && namedChildren(node).some(hasGlob);
}

function findClaudeRmPrompt(target: ITarget, environment: Environment): string | undefined {
  const expansion = leadingExpansion(target.parts[0]);
  if (expansion === undefined) return undefined;
  if (expansion.type === "command_substitution") {
    return (
      `Claude Code stops rm for approval when a target comes from command output (\`${target.text}\`). ` +
      "Resolve the paths first, then run rm with them written literally."
    );
  }
  const name = EXPANSION_NAME.exec(expansion.text)?.[1];
  if (GUARDED_EXPANSION.test(expansion.text) || !target.parts.some(hasGlob)) return undefined;
  if (name !== undefined && environment[name]) return undefined;
  // A variable already inside double quotes needs no quotes of its own.
  const guard = target.text.startsWith('"') ? `\${${name}:?}` : `"\${${name}:?}"`;
  const fix =
    name === undefined
      ? "Use a literal path."
      : `Write it as \`${target.text.replace(expansion.text, guard)}\`, which stops the shell when ` +
        `$${name} is empty, or use a literal path.`;
  return (
    "Claude Code stops rm for approval when a globbed target starts with a variable that may be empty " +
    `(\`${target.text}\`). ${fix}`
  );
}

/** Why Claude Code would stop this command for approval, if it would. */
export function findClaudePrompt(parser: Parser, command: string, environment: Environment): string | undefined {
  return readTree(parser, command, (root) => {
    if (root.hasError) {
      if (!ZSH_PARAMETER_FLAGS.test(command)) return undefined;
      return (
        "Claude Code cannot parse zsh parameter flags such as `${(f)...}` and stops the command for approval. " +
        "Write it in syntax bash also reads: loop over lines with `while IFS= read -r line; do ...; done`, or put " +
        "the logic in a script file and run that."
      );
    }
    for (const node of commandNodes(root)) {
      for (const target of rmTargets(node)) {
        const prompt = findClaudeRmPrompt(target, environment);
        if (prompt !== undefined) return prompt;
      }
    }
    return undefined;
  });
}

export function isHarness(value: string | undefined): value is Harness {
  return value !== undefined && HARNESSES.has(value);
}

export function runPreToolUse(input: unknown, harness: Harness, parser: Parser, environment: Environment): string {
  if (typeof input !== "object" || input === null || !("tool_input" in input)) {
    throw new Error("PreToolUse input must contain tool_input");
  }
  const toolInput = input.tool_input;
  if (
    typeof toolInput !== "object" ||
    toolInput === null ||
    !("command" in toolInput) ||
    typeof toolInput.command !== "string"
  ) {
    throw new Error("PreToolUse input must contain a command");
  }
  const prompt =
    harness === "codex"
      ? findCodexPrompt(parser, toolInput.command)
      : findClaudePrompt(parser, toolInput.command, environment);
  if (prompt === undefined) return "";
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: `Blocked: ${prompt}`,
    },
  });
}

if (import.meta.main) {
  try {
    const harness = Bun.argv[2];
    if (!isHarness(harness)) throw new Error("Pass the harness as the first argument: claude_code or codex");
    const output = runPreToolUse(await Bun.stdin.json(), harness, await createBashParser(), process.env);
    if (output) console.log(output);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
}
