import { expect, test } from "bun:test";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { factory_shop, type IShop } from "./fixtures";

// Behaves like an application's gpui-screenshots command: a phone-sized window at twice the pixels,
// green except for a red button, and a bar that grows in the scene that records a clip.
const RUNNER = `import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
const [, , verb, output, ...rest] = process.argv;
appendFileSync("runs.txt", [verb, ...rest].join(" ") + "\\n");
const names = rest.filter((name) => !name.startsWith("--"));
if (names.includes("broken")) {
  console.error("unknown scene \`broken\`");
  process.exit(1);
}
const draw = (path, boxes) => execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=0x00ff00:size=800x1600", "-frames:v", "1", "-vf", boxes, path]);
for (const name of names) {
  draw(output + "/" + name + ".png", "drawbox=100:1200:200:100:red:fill");
  if (name !== "grow") continue;
  const frames = process.env.GLOSSARY_FRAMES + "/" + name;
  mkdirSync(frames, { recursive: true });
  for (let i = 0; i < 5; i++) draw(frames + "/000" + i + ".png", "drawbox=100:1200:" + (100 + 100 * i) + ":100:red:fill");
}
writeFileSync(output + "/manifest.json", JSON.stringify(names.map((name) => (
  { name, path: output + "/" + name + ".png", width: 800, height: 1600, logical_width: 400, logical_height: 800, scale: 2,
    ...(name === "home" && { target: { x: 50, y: 600, width: 100, height: 50 } }) }))));
`;

async function factory_native(): Promise<IShop> {
  const shop = await factory_shop();
  writeFileSync(join(shop.root, "shots.mjs"), RUNNER);
  shop.edit("glossary/captures.mjs", "  serve:", '  scenes: { phone: ["node", "shots.mjs"] },\n  serve:');
  shop.edit("glossary/captures.mjs", 'target: "#filters"', 'scene: "phone/home"');
  return shop;
}

async function pixel(path: string, x: number, y: number): Promise<number[]> {
  const crop = ["-vf", `format=rgba,crop=1:1:${x}:${y}`, "-f", "rawvideo", "-"];
  return [...(await Bun.$`ffmpeg -v error -i ${path} ${crop}`.quiet()).stdout];
}

const button = "target: { x: 50, y: 600, width: 100, height: 50 }";

test("shows a whole phone screen on a clear background", async () => {
  const shop = await factory_native();
  expect((await shop.refresh("P01")).output).toStartWith("P01  new\n");
  const still = join(shop.media, "P01.webp");
  expect(await pixel(still, 10, 96)).toEqual([0, 0, 0, 0]);
  expect((await pixel(still, 160, 96))[1]).toBeGreaterThan(250);
  expect((await shop.refresh("P01", "--check")).output).toStartWith("P01  same\n");
});

test("crops a native scene to a spotlit part", async () => {
  const shop = await factory_native();
  shop.edit("glossary/captures.mjs", 'scene: "phone/home"', `scene: "phone/home", spotlight: true, ${button}`);
  expect((await shop.refresh("P01")).status).toBe(0);
  const still = join(shop.media, "P01.webp");
  // The window starts at x = 0, so the button stays left of the centre.
  const [red = 0, green = 255] = await pixel(still, 100, 96);
  expect(red).toBeGreaterThan(250);
  expect(green).toBeLessThan(5);
  const [, dimmed = 0, , alpha] = await pixel(still, 250, 96);
  expect(dimmed).toBeGreaterThan(130);
  expect(dimmed).toBeLessThan(150);
  expect(alpha).toBe(255);
});

test("runs each command once and turns saved frames into a clip", async () => {
  const shop = await factory_native();
  shop.edit("glossary/captures.mjs", 'target: "#bar", seconds: 1,', `scene: "phone/grow", ${button}, seconds: 1,`);
  const { status, output } = await shop.refresh("P01", "M02");
  expect(output).toContain("M02  new\nP01  new\n");
  expect(status).toBe(0);
  expect(await Bun.file(join(shop.root, "runs.txt")).text()).toBe("capture home grow --manifest\n");
  const [early] = await pixel(join(shop.media, "M02.webm"), 180, 96);
  const [late] = await pixel(join(shop.media, "M02.webp"), 180, 96);
  expect(early).toBeLessThan(40);
  expect(late).toBeGreaterThan(200);
});

test("explains native captures that can't work", async () => {
  const shop = await factory_native();
  shop.edit("glossary/captures.mjs", "phone/home", "phone/broken");
  const broken = await shop.refresh("P01");
  expect(broken.status).toBe(2);
  expect(broken.output).toContain("unknown scene `broken`");
  shop.edit("glossary/captures.mjs", "phone/broken", "tablet/home");
  expect((await shop.refresh("P01")).output).toContain(
    "P01: scene tablet/home doesn't start with the name of a command",
  );
  shop.edit("glossary/captures.mjs", 'scene: "tablet/home"', 'scene: "phone/home"');
  shop.edit("glossary/captures.mjs", 'target: "#bar", seconds: 1,', 'scene: "phone/home", seconds: 1,');
  expect((await shop.refresh("M02")).output).toContain(
    "M02  failed   The scene saved no pictures in $GLOSSARY_FRAMES/home",
  );
});

test("marks a part from another scene where its box says", async () => {
  const shop = await factory_native();
  shop.edit(
    "glossary/captures.mjs",
    "  scenes:",
    '  screens: { Home: { scene: "phone/other", parts: ["P01"] } },\n  scenes:',
  );
  expect((await shop.refresh("--offline")).output).toContain("Home: on a scene, `parts` gives each code a box");
  shop.edit("glossary/captures.mjs", '["P01"]', "{ P01: { x: 5, y: 6, width: 70, height: 80 } }");
  expect((await shop.refresh("P01")).output).toContain("Home  new\n");
  const { screens } = await import(join(shop.root, "glossary/site/screens.js"));
  expect(screens[0].parts).toEqual([{ code: "P01", x: 5, y: 6, width: 70, height: 80 }]);
  shop.edit("glossary/captures.mjs", "{ P01: { x", "{ Z99: { x");
  expect((await shop.refresh("--offline")).output).toContain("Home: Z99 is no capture");
});

test("marks parts on their screen, with a box the scene can measure itself", async () => {
  const shop = await factory_native();
  shop.edit("glossary/captures.mjs", 'scene: "phone/home"', 'scene: "phone/home", target: "scene"');
  shop.edit("glossary/captures.mjs", "  scenes:", '  screens: { "Phone, home": { scene: "phone/home" } },\n  scenes:');
  expect((await shop.refresh("P01")).output).toContain("Phone, home  new\n");
  const { screens } = await import(join(shop.root, "glossary/site/screens.js"));
  const part = { code: "P01", x: 50, y: 600, width: 100, height: 50 };
  expect(screens).toEqual([{ name: "Phone, home", file: "phone-home.webp", width: 400, height: 800, parts: [part] }]);
  const [red = 0, green = 255] = await pixel(join(shop.root, "glossary/site/screens/phone-home.webp"), 200, 1250);
  expect(red).toBeGreaterThan(250);
  expect(green).toBeLessThan(5);

  // The part moves without its picture changing, because the picture follows it.
  shop.edit("shots.mjs", "y: 600", "y: 590");
  expect((await shop.refresh("P01")).output).toMatch(/Phone, home {2}changed {2}0\.00% of pixels, and its parts moved/);
  shop.edit("glossary/captures.mjs", "Phone, home", "Start");
  const { output } = await shop.refresh("--offline");
  expect(output).toContain("Start: this screen was never photographed");
  expect(output).toContain("Phone, home: not in `screens` any more");
  await shop.refresh("P01");
  expect(readdirSync(join(shop.root, "glossary/site/screens"))).toEqual(["start.webp"]);
  shop.edit("glossary/captures.mjs", 'target: "scene"', 'scene: "phone/other", target: "scene"');
  expect((await shop.refresh("P01")).output).toContain("P01  failed   Scene phone/other reported no box");
});
