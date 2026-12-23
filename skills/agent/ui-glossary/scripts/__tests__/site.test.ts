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
  await page.waitForFunction(() => document.querySelector("img")?.naturalWidth === 320);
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
  await linked.waitForFunction(() => document.querySelector(":target")?.id === "M02");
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
  expect(await page.locator("#motion").innerText()).toBe("Play all");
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
  expect(await page.evaluate(() => document.body.dataset.copied)).toMatch(/^P01 Filter bar http.*#P01$/);
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("denied"));
  });
  await page.click("#M01 .copy");
  expect(await page.inputValue("#M01 .manual")).toMatch(/^M01 Menu slide http.*#M01$/);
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
