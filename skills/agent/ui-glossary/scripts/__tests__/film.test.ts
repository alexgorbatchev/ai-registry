import { expect, test } from "bun:test";
import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { factory_shop, type IShop } from "./fixtures";

// Behaves like `agent-snip screen record`: runs for the whole duration, then writes a bar that moves
// once `act` has created the file `moved`. Notes when it starts and ends.
const RECORDER = `#!/usr/bin/env node
const { execFileSync } = require("node:child_process");
const { appendFileSync, existsSync } = require("node:fs");
const args = process.argv.slice(2);
appendFileSync("log.txt", "start " + args.slice(0, -1).join(" ") + "\\n");
setTimeout(() => {
  const x = existsSync("moved") ? "100*t" : "0";
  const picture = "color=white:size=320x192:rate=60:duration=1[a];color=red:size=40x40:rate=60:duration=1[b];[a][b]overlay=" + x + ":0";
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", picture, args.at(-1)]);
  appendFileSync("log.txt", "end\\n");
}, 1000);
`;

const START = "start screen record --app Shop --duration 1 -o\n";

async function factory_filmed(act: string): Promise<IShop> {
  const shop = await factory_shop();
  mkdirSync(join(shop.root, "bin"));
  writeFileSync(join(shop.root, "bin/agent-snip"), RECORDER);
  chmodSync(join(shop.root, "bin/agent-snip"), 0o755);
  const produce = `produce: (directory) => film(directory + "/bar.mp4", { target: ["--app", "Shop"], seconds: 1, delay: 100, act: ${act} })`;
  const captures = join(shop.root, "glossary/captures.mjs");
  const settings = readFileSync(captures, "utf8")
    .replace(/M01: \{[\s\S]*?\n {4}\},/, `M01: { source: "app.html", seconds: 1, ${produce} },`)
    .replace(/M02: \{[\s\S]*?\n {4}\},/, `M02: { source: "app.html", seconds: 1, ${produce} },`);
  const imports = [
    'import { writeFileSync } from "node:fs";',
    'import { setTimeout as wait } from "node:timers/promises";',
    'import { film } from "./media.mjs";',
    'process.env.PATH = process.cwd() + "/bin:" + process.env.PATH;',
  ];
  writeFileSync(captures, `${imports.join("\n")}\n${settings}`);
  return shop;
}

const log = (shop: IShop) => readFileSync(join(shop.root, "log.txt"), "utf8");

test("films one native clip at a time while its interaction runs", async () => {
  const shop = await factory_filmed('() => writeFileSync("moved", "")');
  expect(await shop.refresh("M01", "M02")).toEqual({ status: 0, output: "M01  new\nM02  new\n" });
  expect(log(shop)).toBe(`${START}end\n`.repeat(2));
  expect(await shop.refresh("M01", "--check")).toEqual({ status: 0, output: "M01  same\n" });
});

test("films again after a failure, but never beside a recording that still runs", async () => {
  const shop = await factory_filmed('() => { throw new Error("no such button"); }');
  const { status, output } = await shop.refresh("M01");
  expect(status).toBe(1);
  expect(output).toContain("M01  failed   no such button");
  expect(log(shop)).toBe(`${START}end\n`.repeat(3));
  expect(readdirSync(shop.media)).toEqual([]);
});

test("refuses a clip that ends before its interaction", async () => {
  const shop = await factory_filmed("() => wait(4000)");
  expect((await shop.refresh("M01")).output).toContain(
    "M01  failed   `act` was still running when the recording ended",
  );
});
