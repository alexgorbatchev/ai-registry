import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright-core";
import { factory_shop, type IShop } from "./fixtures";

let shop: IShop;
let browser: Browser;
let server: ReturnType<typeof Bun.serve>;

beforeAll(async () => {
  shop = await factory_shop(mkdtempSync(join(tmpdir(), "glossary-site-")));
  const screens = 'screens: { "Main window": { parts: ["P01", "M01"] } },';
  shop.edit("glossary/captures.ts", "  serve:", `  ${screens}\n  serve:`);
  shop.edit(
    "glossary/entries.ts",
    'const adjustments = [["Width", "How wide it is."]];',
    'const adjustments = [["Width", "How wide it is."], ["Density", "How tight it is."], ["Shade", "How dark it is."]];',
  );
  expect((await shop.refresh()).status).toBe(0);
  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(request) {
      const { pathname } = new URL(request.url);
      return new Response(Bun.file(join(shop.root, "glossary/site", pathname === "/" ? "index.html" : pathname)));
    },
  });
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
  if (shop) rmSync(shop.root, { recursive: true, force: true });
});

async function open(hash = "", options = {}): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, ...options });
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto(`http://127.0.0.1:${server.port}/${hash}`);
  return page;
}

const background = "getComputedStyle(document.documentElement).backgroundColor";

test("lists, searches, filters and links to entries", async () => {
  const page = await open();
  expect(await page.title()).toBe("Shop glossary · Shop");
  expect(await page.locator("article:visible h2").allTextContents()).toEqual([
    "Filter bar",
    "Menu slide",
    "Progress bar",
  ]);
  expect(await page.locator("#P01 dl dt").allTextContents()).toEqual(["Width", "Density", "Shade"]);
  expect(await page.locator("#P01 .note").isVisible()).toBe(false);
  await page.waitForFunction(() => document.querySelector<HTMLImageElement>("#P01 img")?.naturalWidth === 320);
  await page.fill("#search", "facets");
  expect(await page.locator("article:visible h2").allTextContents()).toEqual(["Filter bar"]);
  await page.selectOption("#group", "M");
  expect(await page.locator("#results").textContent()).toBe("No entries match this search.");
  await page.click("#clear");
  expect(await page.locator("article:visible").count()).toBe(3);
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.click("#groups button:has-text('Motion')");
  expect(await page.locator("#groups [aria-pressed=true]").textContent()).toBe("Motion");
  expect(await page.locator("#results").textContent()).toBe("2 entries");
  await page.close();

  const linked = await open("#m02");
  await linked.waitForFunction(() => document.querySelector(".linked")?.id === "M02");
  expect(await linked.locator("#M02 .note").textContent()).toBe("Slowed down");
  await linked.close();
});

test("clips on screen play until paused, and stay still for reduced motion", async () => {
  const page = await open("", { viewport: { width: 1000, height: 1400 } });
  await page.waitForFunction(() => [...document.querySelectorAll("video")].every((video) => !video.paused));
  await page.click("#M01 .toggle");
  expect(await page.locator("#M01 video").evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
  expect(await page.locator("#M01 .toggle").getAttribute("aria-label")).toBe("Play Menu slide");
  await page.click("#motion");
  expect(await page.locator("#motion").getAttribute("aria-label")).toBe("Play all clips");
  await page.close();

  const calm = await open("", { reducedMotion: "reduce" });
  await calm.waitForTimeout(300);
  expect(await calm.locator("#M02 video").evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
  await calm.close();
});

test("copies a reference, or offers the text when the clipboard is closed", async () => {
  const page = await open();
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => {
      document.body.dataset.copied = text;
    };
  });
  await page.click("#P01 .copy");
  expect(await page.evaluate(() => document.body.dataset.copied)).toBe("Shop P01 Filter bar");
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("denied"));
  });
  await page.click("#M01 .copy");
  expect(await page.inputValue("#M01 .manual")).toBe("Shop M01 Menu slide");
  await page.close();
});

test("follows the system theme until another one is chosen", async () => {
  const page = await open("", { colorScheme: "dark" });
  expect(await page.evaluate(background)).toBe("rgb(21, 21, 24)");
  await page.emulateMedia({ colorScheme: "light" });
  expect(await page.evaluate(background)).toBe("rgb(248, 247, 243)");
  await page.selectOption("#theme", "dark");
  await page.reload();
  expect(await page.evaluate(background)).toBe("rgb(21, 21, 24)");
  expect(await page.inputValue("#theme")).toBe("dark");
  await page.close();
});

test("fits a narrow phone", async () => {
  const page = await open("", { viewport: { width: 320, height: 640 } });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.close();
});

test("falls back to the closest entries, and knows plurals and other words", async () => {
  const page = await open();
  const names = () => page.locator("article:visible h2").allTextContents();
  await page.fill("#search", "purple facets");
  expect(await names()).toEqual(["Filter bar"]);
  expect(await page.locator("#results").textContent()).toBe("Nothing matches every word. Closest: 1 entry");
  await page.fill("#search", "dropdowns");
  expect(await names()).toEqual(["Menu slide"]);
  await page.fill("#search", "zebra");
  expect(await page.locator("#results").textContent()).toBe("No entries match this search.");
  await page.close();
});

test("keeps the filter in the address, and drops the last linked entry", async () => {
  const page = await open("#P01");
  await page.waitForSelector("#P01.linked");
  await page.keyboard.press("/");
  await page.keyboard.type("menu");
  expect(await page.locator(".linked").count()).toBe(0);
  await page.selectOption("#group", "M");
  expect(new URL(page.url()).search).toBe("?q=menu&group=M");
  await page.reload();
  expect(await page.inputValue("#search")).toBe("menu");
  expect(await page.locator("article:visible h2").allTextContents()).toEqual(["Menu slide"]);
  await page.close();
});

test("enlarges a picture and steps through the listed entries", async () => {
  const page = await open();
  await page.click("#P01 .open");
  const viewed = page.locator("#viewed span");
  expect(await viewed.textContent()).toBe("Filter bar");
  await page.waitForFunction(() => document.querySelector<HTMLImageElement>("#viewer img")?.clientWidth === 320);
  await page.keyboard.press("ArrowRight");
  expect(await viewed.textContent()).toBe("Menu slide");
  await page.waitForFunction(() => document.querySelector<HTMLVideoElement>("#viewer video")?.paused === false);
  await page.click("#previous");
  await page.click("#previous");
  expect(await viewed.textContent()).toBe("Progress bar");
  await page.keyboard.press("Escape");
  expect(await page.locator("#viewer").isVisible()).toBe(false);
  await page.click("#M02 .zoom");
  expect(await viewed.textContent()).toBe("Progress bar");
  await page.close();
});

test("leads from a part of a screen to its entry, and back", async () => {
  const page = await open();
  await page.selectOption("#group", "screens");
  expect(await page.locator("article:visible").count()).toBe(0);
  const part = page.locator(".part[data-code=P01]");
  const [box, map] = [await part.boundingBox(), await page.locator(".map").boundingBox()];
  if (!box || !map) throw new Error("The screen shows no part");
  // The part is 200 of the window's 1280 pixels wide, and 300 from its left.
  expect(box.width / map.width).toBeCloseTo(200 / 1280, 2);
  expect((box.x - map.x) / map.width).toBeCloseTo(300 / 1280, 2);
  await part.click();
  await page.waitForSelector("#P01.linked");
  expect(await page.locator("#P01 .shown").textContent()).toBe("Appears on Main window");
  expect(await page.locator("#M02 .shown").isVisible()).toBe(false);
  await page.click("#P01 .shown a");
  await page.waitForSelector(".part.linked[data-code=P01]");
  expect(await page.locator("#screens").isVisible()).toBe(true);
  await page.close();
});

test("puts the labels of a screen beside what they name", async () => {
  const page = await open("?group=screens");
  // Stripes fill the left part of the box and all around it, so the label belongs further right.
  await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 1280, height: 720 });
    const context = canvas.getContext("2d");
    const image = document.querySelector<HTMLImageElement>(".map img");
    if (!context || !image) throw new Error("There is no screen");
    context.fillStyle = "white";
    context.fillRect(0, 0, 1280, 720);
    context.fillStyle = "black";
    for (let x = 0; x < 400; x += 4) context.fillRect(x, 0, 2, 720);
    image.src = canvas.toDataURL();
  });
  // The box starts at 300 of the 1280 pixels.
  await page.waitForFunction(
    () => {
      const label = document.querySelector(".part[data-code=P01] strong")?.getBoundingClientRect();
      const map = document.querySelector(".map")?.getBoundingClientRect();
      return label && map && (label.x - map.x) / map.width > 390 / 1280;
    },
    undefined,
    { timeout: 30_000 },
  );
  await page.close();
});

test("turns the tabs into a menu when they don't fit", async () => {
  const page = await open("", { viewport: { width: 1280, height: 700 } });
  expect(await page.locator("#group").isVisible()).toBe(false);
  await page.evaluate(() => {
    for (const button of document.querySelectorAll("#groups button"))
      button.textContent += " and a much longer name than before";
    dispatchEvent(new Event("resize"));
  });
  expect(await page.locator("#group").isVisible()).toBe(true);
  expect(await page.locator("#groups").isVisible()).toBe(false);
  await page.close();
});

test("says why nothing shows when opened as a file", async () => {
  const page = await browser.newPage();
  await page.goto(`file://${join(shop.root, "glossary/site/index.html")}`);
  expect(await page.locator("#unserved").isVisible()).toBe(true);
  await page.close();
});
