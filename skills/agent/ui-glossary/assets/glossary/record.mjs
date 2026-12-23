import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { writeClip, writePoster, writeStill } from "./media.mjs";

/** Open Chromium with whichever Playwright package the project has installed. */
export async function launch(options = {}) {
  for (const name of ["playwright", "@playwright/test", "playwright-core"]) {
    let found;
    try {
      found = await import(name);
    } catch (error) {
      if (error.code === "ERR_MODULE_NOT_FOUND" && error.message.includes(name)) continue;
      throw error;
    }
    return (found.chromium ?? found.default.chromium).launch(options);
  }
  throw new Error("Playwright is not installed. Add it to the project, then install its Chromium.");
}

/**
 * The part of the window to photograph: the usual frame centred on the target,
 * or a larger one of the same shape when the target doesn't fit.
 */
export function region(box, size, viewport, padding = 16) {
  const aspect = size.width / size.height;
  const width = Math.max(size.width, box.width + 2 * padding, (box.height + 2 * padding) * aspect);
  const height = width / aspect;
  if (width > viewport.width || height > viewport.height) {
    const needed = `${Math.ceil(width)}×${Math.ceil(height)}`;
    throw new Error(`The target needs ${needed} pixels of the window. Raise \`viewport\` or pick a smaller target.`);
  }
  const clamp = (value, limit) => Math.min(Math.max(value, 0), limit);
  return {
    x: clamp(box.x + box.width / 2 - width / 2, viewport.width - width),
    y: clamp(box.y + box.height / 2 - height / 2, viewport.height - height),
    width,
    height,
  };
}

// Dim everything but the target. The top layer covers dialogs and menus too.
function spotlight(target) {
  return target.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    const shade = document.createElement("div");
    shade.popover = "manual";
    shade.style.cssText =
      "all: initial; position: fixed; border-radius: 6px; outline: 3px solid #4da3ff; pointer-events: none; box-shadow: 0 0 0 9999px rgb(0 0 0 / 45%);" +
      `left: ${x - 4}px; top: ${y - 4}px; width: ${width + 8}px; height: ${height + 8}px;`;
    document.body.append(shade);
    shade.showPopover();
  });
}

// Wait for fonts, images and entrance animations by comparing pictures.
async function settled(page, options) {
  let previous;
  for (let i = 0; i < 25; i++) {
    const picture = await page.screenshot(options);
    if (previous?.equals(picture)) return picture;
    previous = picture;
    await wait(100);
  }
  throw new Error("The picture never stopped changing. Freeze what moves in `prepare`, or record a clip.");
}

/** Turn pictures taken at uneven times into evenly spaced frames. */
export function resample(shots, seconds, fps) {
  let index = 0;
  return Array.from({ length: Math.round(seconds * fps) }, (_, i) => {
    while (index + 1 < shots.length && shots[index + 1].at <= i / fps) index++;
    return shots[index].picture;
  });
}

// Take pictures as fast as the browser allows while the interaction runs.
async function perform(page, target, { act, seconds }, options) {
  const shots = [{ at: 0, picture: await page.screenshot(options) }];
  const start = performance.now();
  let failure;
  let finished = false;
  const acting = act(page, target).then(
    () => (finished = true),
    (error) => (failure = error),
  );
  for (let at = 0; at < seconds && !failure; at = (performance.now() - start) / 1000) {
    shots.push({ at, picture: await page.screenshot(options) });
  }
  if (!failure && !finished) {
    throw new Error(`\`act\` was still running after ${seconds} seconds. Raise \`seconds\` or shorten it.`);
  }
  await acting;
  if (failure) throw failure;
  return shots;
}

async function* draw(page, target, { frame, seconds }, fps, options) {
  const total = Math.round(seconds * fps);
  for (let i = 0; i < total; i++) {
    await frame(page, i / total, target);
    yield await page.screenshot(options);
  }
}

async function encode({ still, ...clip }, code, { config, size, directory }) {
  const { fps, scale, captures } = config;
  const { background, seconds, poster: at = 0.75, quality = config.quality } = captures[code];
  const picture = { pixels: { width: size.width * scale, height: size.height * scale }, background, quality };
  const poster = join(directory, `${code}.webp`);
  if (!seconds) return writeStill(still, poster, picture);
  const movie = join(directory, `${code}.webm`);
  await writeClip(clip, movie, { ...picture, fps });
  await writePoster(movie, poster, { ...picture, at, seconds, fps });
}

async function photograph(code, job) {
  const { browser, config, size, directory } = job;
  const capture = config.captures[code];
  const viewport = capture.viewport ?? config.viewport ?? { width: 1280, height: 800 };
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: config.scale,
    colorScheme: "light",
    locale: "en-US",
    timezoneId: "UTC",
    reducedMotion: capture.seconds ? "no-preference" : "reduce",
    ...config.context,
    ...capture.context,
  });
  try {
    const page = await context.newPage();
    const problems = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await config.setup?.(page);
    const url = new URL(capture.path ?? "/", config.url).href;
    const response = await page.goto(url);
    if (response && !response.ok()) throw new Error(`${url} answered ${response.status()}`);
    await capture.prepare?.(page);
    const target = page.locator(capture.target);
    await target.waitFor({ timeout: 10_000 });
    await target.scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    // Late images would otherwise pop in after the picture looks settled. Pages that keep polling
    // never go quiet, so don't wait for long.
    await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
    const clip = region(await target.boundingBox(), size, viewport, capture.padding);
    if (capture.spotlight) await spotlight(target);
    const moving = { clip, animations: "allow", caret: "initial" };
    const result = {};
    if (!capture.seconds) {
      result.still = join(directory, `${code}.png`);
      await writeFile(result.still, await settled(page, { clip, animations: "disabled" }));
    } else if (capture.frame) {
      result.frames = draw(page, target, capture, config.fps, moving);
    } else {
      result.frames = resample(await perform(page, target, capture, moving), capture.seconds, config.fps);
    }
    // Frames are drawn while they are encoded, so finish before closing the page.
    await encode(result, code, job);
    if (problems.length) throw new Error(`The page reported an error: ${problems[0]}`);
  } finally {
    await context.close();
  }
}

/** Write CODE.webp, and CODE.webm for a clip, into `job.directory`. */
export async function record(code, job) {
  const { produce } = job.config.captures[code];
  if (!produce) return photograph(code, job);
  const path = await produce(await mkdtemp(join(job.directory, `${code}-`)));
  return encode({ still: path, source: path }, code, job);
}
