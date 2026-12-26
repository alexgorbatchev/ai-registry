import { expect, test } from "bun:test";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { factory_shop } from "./fixtures";

test("offline checks catch entries, captures, sources, built site, and media that drifted apart", async () => {
  const shop = await factory_shop();
  await shop.refresh("P01", "M02");
  const missing = await shop.refresh("--offline");
  expect(missing.status).toBe(1);
  expect(missing.output).toStartWith("M01.webm: missing\nM01.webp: missing\nM01: never photographed\n");
  expect(missing.output).toMatch(/Photograph again with: bun .*refresh\.ts M01\n$/);

  writeFileSync(join(shop.media, "P07.webp"), "");
  writeFileSync(join(shop.media, "M01.webp"), "not a picture");
  rmSync(join(shop.media, "M02.webm"));
  const damaged = await shop.refresh("--offline");
  expect(damaged.output).toContain("P07.webp: belongs to no entry");
  expect(damaged.output).toMatch(/M01\.webp: (ffprobe failed|M01\.webp holds no picture)/);
  expect(damaged.output).toContain("M02.webm: missing");

  // Editing entries.ts without rebuilding site/glossary.js is caught by --offline.
  shop.edit("glossary/entries.ts", "Narrows the list.", "Filters the catalog.");
  const staleSite = await shop.refresh("--offline");
  expect(staleSite.status).toBe(1);
  expect(staleSite.output).toContain("site/glossary.js: out of date with its TypeScript sources");
  expect(staleSite.output).toMatch(/Rebuild the page with: bun .*build\.ts/);
  expect((await shop.build()).status).toBe(0);
  expect((await shop.refresh("--offline")).output).not.toContain("site/glossary.js");

  shop.edit("glossary/entries.ts", 'code: "P01", name: "Filter bar"', 'code: "P09", name: "menu slide"');
  shop.edit("glossary/entries.ts", 'the upload.", adjustments, clip: true', 'the upload.", adjustments');
  shop.edit("glossary/captures.ts", '"app.ts"]', '"moved.ts"]');
  const drifted = await shop.refresh("P01");
  expect(drifted.status).toBe(2);
  expect(drifted.output.trim().split("\n")).toEqual([
    "P09: this code is retired. Pick a new one",
    "P09: no capture",
    "M01: name used twice",
    "M02: `clip` and `seconds` disagree",
    "P01: a capture without an entry",
    "M02: source moved.ts doesn't exist",
  ]);
});

test("catches malformed adjustment rows in entries.ts", async () => {
  const shop = await factory_shop();
  shop.edit(
    "glossary/entries.ts",
    'const adjustments = [["Width", "How wide it is."]];',
    'const adjustments = [["Width", "How wide it is.", "Extra"]];',
  );
  const bad = await shop.refresh("--offline");
  expect(bad.status).toBe(1);
  expect(bad.output).toContain("P01: needs a name, a description and at least one adjustment");
});

test("accepts pictures and movies made by another tool, without an application", async () => {
  const shop = await factory_shop();
  const make = (name: string, source: string, more: string) =>
    `produce: async (directory) => { const path = directory + "/${name}"; const { execFileSync } = await import("node:child_process"); ` +
    `execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "${source}", ${more} path]); return path; }`;
  shop.edit("glossary/captures.ts", 'target: "#filters"', make("a.png", "testsrc=size=200x400", '"-frames:v", "1",'));
  shop.edit("glossary/captures.ts", 'target: "#bar"', make("a.mp4", "testsrc=size=640x384:rate=30:duration=1", ""));
  shop.edit("glossary/captures.ts", 'serve: ["bun", "app.ts"', 'serve: ["no-such-command"');
  expect(await shop.refresh("P01", "M02")).toEqual({ status: 0, output: "M02  new\nP01  new\n" });
  expect((await shop.refresh("--offline")).output).toStartWith("M01.webm: missing\nM01.webp: missing\nM01: never");
  const web = await shop.refresh("M01");
  expect(web.status).toBe(2);
  expect(web.output).toContain("exited before anything answered");
});

test("explains itself", async () => {
  const shop = await factory_shop();
  expect((await shop.refresh("--help")).output).toContain("--offline");
  expect(await shop.refresh("P05")).toEqual({ status: 2, output: "Unknown code: P05\n" });
  expect((await shop.refresh("--nope")).status).toBe(2);
  expect((await shop.refresh("--jobs", "0")).status).toBe(2);
  shop.edit("glossary/captures.ts", "  serve:", "  // serve:");
  expect((await shop.refresh()).output).toContain("Start the application, or set `serve`");
});
