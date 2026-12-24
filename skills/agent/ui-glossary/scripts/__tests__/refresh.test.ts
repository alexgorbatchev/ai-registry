import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { factory_shop } from "./fixtures";

const answers = (port: number) =>
  fetch(`http://127.0.0.1:${port}`).then(
    () => true,
    () => false,
  );

test("photographs everything, and a second look finds nothing new", async () => {
  const shop = await factory_shop();
  const first = await shop.refresh();
  expect(first).toEqual({ status: 0, output: "M01  new\nM02  new\nP01  new\n" });
  expect(readdirSync(shop.media).sort()).toEqual(["M01.webm", "M01.webp", "M02.webm", "M02.webp", "P01.webp"]);
  expect(readdirSync(join(shop.root, "glossary")).filter((name) => name.startsWith("."))).toEqual([]);
  expect(await answers(shop.port)).toBe(false);
  expect(await shop.refresh("--offline")).toEqual({ status: 0, output: "Entries, captures, code and media agree.\n" });
  expect(await shop.refresh("--check")).toEqual({ status: 0, output: "M01  same\nM02  same\nP01  same\n" });
});

test("replaces only what looks different, and only when asked to write", async () => {
  const shop = await factory_shop();
  await shop.refresh("P01", "M02");
  shop.edit("app.html", "background: #06c", "background: #60c");
  const clip = readFileSync(join(shop.media, "M02.webm"));
  const still = readFileSync(join(shop.media, "P01.webp"));
  const check = await shop.refresh("P01", "M02", "--check");
  expect(check.status).toBe(1);
  expect(check.output).toMatch(/P01 {2}changed {2}2\d\.\d+% of pixels/);
  expect(check.output).toContain("M02  same");
  expect(readFileSync(join(shop.media, "P01.webp")).equals(still)).toBe(true);
  expect((await shop.refresh("P01", "M02")).status).toBe(0);
  expect(readFileSync(join(shop.media, "P01.webp")).equals(still)).toBe(false);
  expect(readFileSync(join(shop.media, "M02.webm")).equals(clip)).toBe(true);
});

test("notices a clip that starts the same but ends differently", async () => {
  const shop = await factory_shop();
  await shop.refresh("M01");
  shop.edit("app.html", "#menu.open { width: 300px }", "#menu.open { width: 150px }");
  const slide = await shop.refresh("m01", "--check");
  expect(slide.output).toMatch(/^M01 {2}changed/);
});

test("a failed capture keeps the good ones, names what to repeat and stops the application", async () => {
  const shop = await factory_shop();
  shop.edit("glossary/captures.mjs", 'target: "#bar"', 'path: "/missing", target: "#bar"');
  const { status, output } = await shop.refresh("P01", "M02");
  expect(status).toBe(1);
  expect(output).toContain("P01  new");
  expect(output).toMatch(/M02 {2}failed {3}http.*\/missing answered 404/);
  expect(output).toMatch(/Not replaced\. Try again with: node .*refresh\.mjs M02\n/);
  expect(readdirSync(shop.media)).toEqual(["P01.webp"]);
  expect(await answers(shop.port)).toBe(false);
});

test("says why a picture can't be used", async () => {
  const shop = await factory_shop();
  shop.edit("app.html", "</style>", "#bar { animation: x 1s infinite } @keyframes x { to { left: 0 } }</style>");
  shop.edit("glossary/captures.mjs", "20 + 100 * t", "20");
  shop.edit("app.html", "#bar { animation", "#unused { animation");
  shop.edit("glossary/captures.mjs", 'target: "#filters"', 'target: "#filters", viewport: { width: 150, height: 300 }');
  shop.edit("glossary/captures.mjs", "waitForTimeout(400)", "waitForTimeout(4000)");
  const { status, output } = await shop.refresh();
  expect(status).toBe(1);
  expect(output).toMatch(/P01 {2}failed {3}The target is 200×80, larger than its window/);
  expect(output).toMatch(/M01 {2}failed {3}`act` was still running after 2 seconds/);
  expect(output).toMatch(/M02 {2}failed {3}Nothing moves in this clip/);
});

test("pages that throw or never settle fail instead of being documented", async () => {
  const shop = await factory_shop();
  shop.edit(
    "app.html",
    '<div id="menu">',
    "<script>setTimeout(() => { throw new Error('boom'); })</script><div id=\"menu\">",
  );
  expect((await shop.refresh("P01")).output).toContain("P01  failed   The page reported an error: boom");
  shop.edit("app.html", "throw new Error('boom');", "setInterval(() => { filters.textContent = Math.random(); }, 20);");
  expect((await shop.refresh("P01")).output).toContain("P01  failed   The picture never stopped changing");
});

test("waits for late images and dims what surrounds a spotlit part", async () => {
  const shop = await factory_shop();
  shop.edit("app.html", ">Filters<", '><img src="/late.svg" /><');
  shop.edit("glossary/captures.mjs", 'target: "#filters"', 'target: "#filters", spotlight: true');
  expect((await shop.refresh("P01")).output).toBe("P01  new\n");
  const pixel = async (x: number, y: number) => {
    const crop = ["-vf", `crop=1:1:${x}:${y}`, "-pix_fmt", "rgb24", "-f", "rawvideo", "-"];
    return [...(await Bun.$`ffmpeg -v error -i ${join(shop.media, "P01.webp")} ${crop}`.quiet()).stdout];
  };
  expect(await pixel(160, 96)).toEqual([0, 255, 0]);
  // The part spans x 60 to 260. Its outline leaves a gap of undimmed page around it.
  expect(await pixel(55, 96)).toEqual([255, 255, 255]);
  const [corner = 255] = await pixel(4, 4);
  expect(corner).toBeGreaterThan(130);
  expect(corner).toBeLessThan(150);
});

test.each([900, 3000])("records an interaction again when it ran %d ms late", async (delay) => {
  const shop = await factory_shop();
  shop.edit("glossary/captures.mjs", "export default {", 'import { rmSync } from "node:fs";\nexport default {');
  shop.edit(
    "glossary/captures.mjs",
    "await page.waitForTimeout(400);",
    `try { rmSync("late"); await page.waitForTimeout(${delay}); } catch {} await page.waitForTimeout(400);`,
  );
  expect((await shop.refresh("M01")).status).toBe(0);
  writeFileSync(join(shop.root, "late"), "");
  expect(await shop.refresh("M01")).toEqual({ status: 0, output: "M01  same\n" });
  expect(existsSync(join(shop.root, "late"))).toBe(false);
});
