#!/usr/bin/env bun
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildSite } from "../assets/glossary/build";

const help = `Copy the glossary tool into a project, or bring a project's copy up to date.

Usage: bun install.ts DIRECTORY [--force]

  DIRECTORY   The glossary's directory in the project, such as path/to/project/glossary.
  --force     Also replace tool files that were edited in the project.

Entries, captures, colors, fonts and media belong to the project and are never replaced. Edited tool
files are shown and stop the update. tool.json remembers what was installed.
Exit codes: 0 installed or up to date, 1 edited files stopped the update, 2 wrong usage.`;

const template = join(dirname(fileURLToPath(import.meta.url)), "../assets/glossary");
const own = new Set(["captures.ts", "entries.ts", "package.json", "screens.ts", "site/theme.css"]);
const generated = new Set(["site/glossary.js", "site/theme.js"]);
const isFont = (name: string) => /\.woff2$|OFL\.txt$/.test(name);
const ignored = ".glossary-*/\nchanges/\nnode_modules/\n";

async function hash(path: string): Promise<string> {
  return createHash("sha256")
    .update(await readFile(path))
    .digest("hex")
    .slice(0, 16);
}

async function install(target: string, force: boolean): Promise<number> {
  const isNew = !existsSync(join(target, "captures.ts"));
  const names = (await readdir(template, { recursive: true, withFileTypes: true }))
    .filter((item) => item.isFile())
    .map((item) => relative(template, join(item.parentPath, item.name)).replaceAll("\\", "/"))
    .filter((name) => !generated.has(name))
    .sort();
  const tool = names.filter((name) => !own.has(name) && !isFont(name));
  const record = join(target, "tool.json");
  const installed: Record<string, string> = existsSync(record)
    ? (JSON.parse(await readFile(record, "utf8")) as Record<string, string>)
    : {};
  const latest: Record<string, string> = Object.fromEntries(
    await Promise.all(tool.map(async (name) => [name, await hash(join(template, name))] as const)),
  );

  const edited: string[] = [];
  for (const name of new Set([...tool, ...Object.keys(installed)])) {
    const path = join(target, name);
    if (!existsSync(path)) continue;
    const present = await hash(path);
    if (present !== installed[name] && present !== latest[name]) edited.push(name);
  }
  if (edited.length && !force) {
    for (const name of edited) {
      const source = existsSync(join(template, name)) ? join(template, name) : "/dev/null";
      spawnSync("git", ["--no-pager", "diff", "--no-index", source, join(target, name)], { stdio: "inherit" });
    }
    process.stderr.write(`Edited in the project: ${edited.join(", ")}\nNothing was changed. --force replaces them.\n`);
    return 1;
  }

  const copies: string[] = [];
  for (const name of tool) {
    const path = join(target, name);
    if (!existsSync(path) || (await hash(path)) !== latest[name]) copies.push(name);
  }
  // A glossary that removed the bundled title font keeps doing without it.
  copies.push(
    ...names.filter((name) => !tool.includes(name) && (isNew || !isFont(name)) && !existsSync(join(target, name))),
  );
  for (const name of copies) {
    await mkdir(dirname(join(target, name)), { recursive: true });
    await copyFile(join(template, name), join(target, name));
  }
  const gone = Object.keys(installed).filter((name) => !latest[name]);
  for (const name of gone) await rm(join(target, name), { force: true });
  if (!existsSync(join(target, ".gitignore"))) await writeFile(join(target, ".gitignore"), ignored);
  await writeFile(record, `${JSON.stringify(latest, null, 2)}\n`);
  const needsBuild =
    copies.length > 0 || gone.length > 0 || [...generated].some((name) => !existsSync(join(target, name)));
  if (needsBuild) await buildSite(target);
  for (const name of copies) console.log(`written  ${name}`);
  for (const name of gone) console.log(`removed  ${name}`);
  if (!copies.length && !gone.length) console.log("Already up to date.");
  return 0;
}

async function main(args: readonly string[]): Promise<number> {
  let options;
  try {
    options = parseArgs({
      args: [...args],
      allowPositionals: true,
      options: { force: { type: "boolean", default: false }, help: { type: "boolean", short: "h" } },
    });
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 2;
  }
  const { values, positionals } = options;
  if (values.help) {
    console.log(help);
    return 0;
  }
  if (positionals.length !== 1) {
    process.stderr.write(`${help}\n`);
    return 2;
  }
  return install(resolve(positionals[0]), values.force);
}

process.exitCode = await main(Bun.argv.slice(2));
