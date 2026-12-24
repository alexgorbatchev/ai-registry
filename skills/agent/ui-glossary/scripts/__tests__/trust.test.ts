import { expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { factory_shop, type IShop } from "./fixtures";

const answers = (port: number) =>
  fetch(`http://127.0.0.1:${port}`).then(
    () => true,
    () => false,
  );

const leftovers = (shop: IShop) =>
  readdirSync(join(shop.root, "glossary")).filter((name) => name.startsWith(".glossary-"));

test("notices a color change nobody would see at a glance, in stills and drawn clips", async () => {
  const shop = await factory_shop();
  await shop.refresh("P01", "M02");
  shop.edit("app.html", "background: #06c", "background: #0669cc");
  shop.edit("app.html", "background: #090", "background: #0a9d0a");
  const { status, output } = await shop.refresh("P01", "M02", "--check");
  expect(status).toBe(1);
  expect(output).toMatch(/M02 {2}changed.*\nP01 {2}changed/);
});

test("replaces a clip whose movement lasts just as long but is timed differently", async () => {
  const shop = await factory_shop();
  await shop.refresh("M02");
  shop.edit("glossary/captures.mjs", "20 + 100 * t", "20 + 100 * t * t");
  expect((await shop.refresh("M02", "--check")).output).toMatch(/^M02 {2}changed/);
});

test("replaces the still of a drawn clip when only its moment changes", async () => {
  const shop = await factory_shop();
  await shop.refresh("M02");
  const poster = readFileSync(join(shop.media, "M02.webp"));
  shop.edit("glossary/captures.mjs", 'target: "#bar", seconds: 1', 'target: "#bar", poster: 0.1, seconds: 1');
  expect((await shop.refresh("M02")).output).toMatch(/^M02 {2}changed/);
  expect(readFileSync(join(shop.media, "M02.webp")).equals(poster)).toBe(false);
});

test("replaces nothing when recordings of an interaction disagree with each other", async () => {
  const shop = await factory_shop();
  await shop.refresh("M01");
  const clip = readFileSync(join(shop.media, "M01.webm"));
  // Every recording opens the menu to another width.
  shop.edit("glossary/captures.mjs", "export default {", "let width = 0;\nexport default {");
  shop.edit(
    "glossary/captures.mjs",
    'await page.click("#open");',
    'width += 70; await page.addStyleTag({ content: `#menu.open { width: ${width}px !important }` }); await page.click("#open");',
  );
  const { status, output } = await shop.refresh("M01");
  expect(status).toBe(1);
  expect(output).toContain("M01  failed   Its recordings differ from each other");
  expect(readFileSync(join(shop.media, "M01.webm")).equals(clip)).toBe(true);
});

test("refuses an application it didn't start, unless told to use it", async () => {
  const shop = await factory_shop();
  const server = Bun.serve({
    port: shop.port,
    hostname: "127.0.0.1",
    fetch: () => new Response(Bun.file(join(shop.root, "app.html"))),
  });
  try {
    const refused = await shop.refresh("P01");
    expect(refused.status).toBe(2);
    expect(refused.output).toContain("Something already answers at");
    expect(existsSync(shop.media)).toBe(false);
    expect(await shop.refresh("P01", "--reuse")).toEqual({ status: 0, output: "P01  new\n" });
  } finally {
    await server.stop(true);
  }
});

test("an interrupted run leaves no files and stops the application", async () => {
  const shop = await factory_shop();
  shop.edit("glossary/captures.mjs", "waitForTimeout(400)", "waitForTimeout(60000)");
  shop.edit("glossary/captures.mjs", "seconds: 2,", "seconds: 90,");
  const child = Bun.spawn(["node", join(shop.root, "glossary/refresh.mjs"), "M01"], {
    cwd: shop.root,
    stdout: "ignore",
    stderr: "ignore",
  });
  while (!(await answers(shop.port))) await Bun.sleep(50);
  await Bun.sleep(1000);
  expect(leftovers(shop)).toHaveLength(1);
  child.kill("SIGINT");
  expect(await child.exited).toBe(130);
  expect(leftovers(shop)).toEqual([]);
  for (let i = 0; i < 50 && (await answers(shop.port)); i++) await Bun.sleep(100);
  expect(await answers(shop.port)).toBe(false);
});

test("names what is missing instead of repeating a tool's first line", async () => {
  const shop = await factory_shop();
  shop.edit("glossary/captures.mjs", 'target: "#filters"', 'target: "#gone"');
  shop.edit(
    "glossary/captures.mjs",
    'source: ["app.html", "app.mjs"], target: "#bar", seconds: 1,',
    'source: "app.html", seconds: 1, async produce(directory) { const { run } = await import("./media.mjs"); await run("node", ["-e", "console.error(\'compiling\\\\nno display found\'); process.exit(3)"]); },',
  );
  const { output } = await shop.refresh("P01", "M02");
  expect(output).toContain("P01  failed   Nothing visible matched `#gone` within 10 seconds");
  expect(output).toMatch(/M02 {2}failed {3}node failed \(3\):/);
  expect(output).toContain("no display found");

  mkdirSync(join(shop.root, "bin"));
  writeFileSync(join(shop.root, "bin/ffmpeg"), "#!/bin/sh\necho \"Unknown encoder 'libwebp'\" >&2\nexit 8\n", {
    mode: 0o755,
  });
  shop.edit(
    "glossary/captures.mjs",
    "export default {",
    'process.env.PATH = process.cwd() + "/bin:" + process.env.PATH;\nexport default {',
  );
  const bare = await shop.refresh("P01");
  expect(bare.status).toBe(2);
  expect(bare.output).toContain("needs ffmpeg 5.1 or newer with libwebp and libvpx-vp9");
  expect(bare.output).toContain("Unknown encoder 'libwebp'");
});

test("shortens a movie that runs on, and refuses one that ends too early", async () => {
  const shop = await factory_shop();
  const movie = (duration: number) =>
    `produce: async (directory) => { const { run } = await import("./media.mjs"); const path = directory + "/a.mp4"; ` +
    `await run("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=size=640x384:rate=30:duration=${duration}", path]); return path; }`;
  shop.edit("glossary/captures.mjs", 'target: "#bar"', movie(3));
  expect(await shop.refresh("M02")).toEqual({ status: 0, output: "M02  new\n" });
  const probe =
    await Bun.$`ffprobe -v error -count_packets -show_entries stream=nb_read_packets -of csv=p=0 ${join(shop.media, "M02.webm")}`.quiet();
  expect(probe.stdout.toString().trim()).toBe("10");
  shop.edit("glossary/captures.mjs", "duration=3", "duration=0.5");
  expect((await shop.refresh("M02")).output).toMatch(/M02 {2}failed {3}The movie is only about 0\.\d of the 1 seconds/);
});

test("shows what changed before, after and in difference, beside the entry's text", async () => {
  const shop = await factory_shop();
  await shop.refresh("P01");
  shop.edit("app.html", "width: 200px", "width: 160px");
  await shop.refresh("P01");
  const sheet = join(shop.root, "glossary/changes");
  expect(readdirSync(sheet).sort()).toEqual(["P01-difference.webp", "P01-new.webp", "P01-old.webp", "index.html"]);
  const text = readFileSync(join(sheet, "index.html"), "utf8");
  expect(text).toContain("P01 Filter bar");
  expect(text).toContain("Narrows the list.");
  const count =
    await Bun.$`ffmpeg -v error -i ${join(sheet, "P01-difference.webp")} -pix_fmt rgb24 -f rawvideo -`.quiet();
  const red = [...Array(320 * 192).keys()].filter((i) => count.stdout[3 * i] === 226 && count.stdout[3 * i + 1] === 26);
  expect(red.length).toBeGreaterThan(1000);
  // Nothing changed since, so there is nothing to compare.
  await shop.refresh("P01");
  expect(existsSync(sheet)).toBe(false);
});
