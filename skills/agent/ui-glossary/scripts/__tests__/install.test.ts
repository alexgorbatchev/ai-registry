import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { factory_testDirectory } from "../../../../../packages/registry-cli/src/__tests__/fixtures";

const SCRIPT = join(import.meta.dir, "../install.ts");

function install(...args: string[]) {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", SCRIPT, ...args]);
  return { status: exitCode, output: stdout.toString() + stderr.toString() };
}

test("installs everything once, then keeps what belongs to the project", () => {
  const target = join(factory_testDirectory("glossary-install-"), "glossary");
  expect(install(target).status).toBe(0);
  expect(readFileSync(join(target, ".gitignore"), "utf8")).toContain("changes/");
  expect(existsSync(join(target, "site/glossary.js"))).toBe(true);
  expect(existsSync(join(target, "site/theme.js"))).toBe(true);
  expect(install(target)).toEqual({ status: 0, output: "Already up to date.\n" });

  writeFileSync(join(target, "site/theme.css"), "mine");
  writeFileSync(join(target, "captures.ts"), "mine");
  for (const name of readdirSync(join(target, "site"))) if (name.endsWith(".woff2")) rmSync(join(target, "site", name));
  // An older version of one tool file, one that was dropped since, and a missing one.
  const record = join(target, "tool.json");
  const files = JSON.parse(readFileSync(record, "utf8")) as Record<string, string>;
  writeFileSync(join(target, "media.ts"), "older");
  writeFileSync(join(target, "dropped.ts"), "older");
  const hash = new Bun.CryptoHasher("sha256").update("older").digest("hex").slice(0, 16);
  writeFileSync(record, JSON.stringify({ ...files, "media.ts": hash, "dropped.ts": hash }));
  rmSync(join(target, "src/search.ts"));
  const { status, output } = install(target);
  expect(status).toBe(0);
  expect(output.split("\n").sort()).toEqual(["", "removed  dropped.ts", "written  media.ts", "written  src/search.ts"]);
  expect(readFileSync(join(target, "site/theme.css"), "utf8")).toBe("mine");
  expect(readFileSync(join(target, "captures.ts"), "utf8")).toBe("mine");
  expect(existsSync(join(target, "dropped.ts"))).toBe(false);
});

test("shows an edited tool file and stops, unless forced", () => {
  const target = join(factory_testDirectory("glossary-install-"), "glossary");
  install(target);
  const path = join(target, "record.ts");
  const original = readFileSync(path, "utf8");
  writeFileSync(path, original.replace("5000", "800"));
  const stopped = install(target);
  expect(stopped.status).toBe(1);
  expect(stopped.output).toMatch(/\+.*800/);
  expect(stopped.output).toContain("Edited in the project: record.ts");
  expect(readFileSync(path, "utf8")).not.toBe(original);
  expect(install(target, "--force").output).toBe("written  record.ts\n");
  expect(readFileSync(path, "utf8")).toBe(original);
});

test("explains itself", () => {
  expect(install("--help").output).toContain("--force");
  expect(install().status).toBe(2);
  expect(install("a", "--nope").status).toBe(2);
});
