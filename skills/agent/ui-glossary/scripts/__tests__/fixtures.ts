import { cpSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { factory_testDirectory } from "../../../../../packages/registry-cli/src/__tests__/fixtures";

const TEMPLATE = join(import.meta.dir, "../../assets/glossary");
const PLAYWRIGHT = join(import.meta.dir, "../../../../../node_modules/playwright-core");

const APP = `import { createServer } from "node:http";
import { readFileSync } from "node:fs";
const page = new URL("app.html", import.meta.url);
createServer((request, response) => {
  if (request.url === "/missing") return response.writeHead(404).end();
  if (request.url === "/late.svg") {
    const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><rect width="200" height="80" fill="#0f0"/></svg>';
    return setTimeout(() => response.setHeader("content-type", "image/svg+xml").end(picture), 700);
  }
  response.setHeader("content-type", "text/html").end(readFileSync(page));
}).listen(Number(process.argv[2]), "127.0.0.1");
`;

const PAGE = `<!doctype html><title>Shop</title>
<style>
  body { margin: 0; font: 16px sans-serif; background: #fff }
  #filters { position: absolute; left: 300px; top: 200px; width: 200px; height: 80px; background: #06c; color: #fff }
  #menu { position: absolute; left: 100px; top: 500px; width: 0; height: 60px; background: #c33; transition: width .4s }
  #menu.open { width: 300px }
  #bar { position: absolute; left: 700px; top: 200px; width: 20px; height: 20px; background: #090 }
</style>
<div id="filters">Filters</div><button id="open" onclick="menu.classList.toggle('open')">Menu</button>
<div id="menu"></div><div id="bar"></div>`;

const ENTRIES = `export const title = "Shop glossary";
export const intro = "Names for everything in the shop.";
export const app = { name: "Shop", href: "/" };
export const size = { width: 320, height: 192 };
export const groups = { P: "Parts", M: "Motion" };
export const retired = ["P09"];
const adjustments = [["Width", "How wide it is."]];
export const entries = [
  { code: "P01", name: "Filter bar", description: "Narrows the list.", adjustments, keywords: "facets" },
  { code: "M01", name: "Menu slide", description: "The menu opens from the left.", adjustments, clip: true },
  { code: "M02", name: "Progress bar", description: "Grows with the upload.", adjustments, clip: true, note: "Slowed down" },
];
`;

const CAPTURES = `export default {
  url: "http://127.0.0.1:PORT",
  serve: ["bun", "app.ts", "PORT"],
  root: new URL("..", import.meta.url),
  scale: 1,
  fps: 10,
  captures: {
    P01: { source: "app.html", target: "#filters" },
    M01: {
      source: "app.html", target: "#open", viewport: { width: 1000, height: 700 }, seconds: 2,
      async prepare(page) { await page.addStyleTag({ content: "#menu { top: 40px !important; left: 10px !important }" }); },
      async act(page) { await page.waitForTimeout(400); await page.click("#open"); },
    },
    M02: {
      source: ["app.html", "app.ts"], target: "#bar", seconds: 1,
      frame: (page, t) => page.evaluate((t) => { document.querySelector("#bar").style.width = 20 + 100 * t + "px"; }, t),
    },
  },
};
`;

type Edit = (path: string, from: string | RegExp, to: string) => void;

export interface IShop {
  root: string;
  media: string;
  port: number;
  edit: Edit;
  build: () => Promise<{ status: number; output: string }>;
  refresh: (...args: string[]) => Promise<{ status: number; output: string }>;
}

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = address && typeof address === "object" ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

/** A small application with a complete glossary and no media yet. The caller of a given `root` removes it. */
export async function factory_shop(root = factory_testDirectory("glossary-")): Promise<IShop> {
  const port = await freePort();
  const glossary = join(root, "glossary");
  cpSync(TEMPLATE, glossary, { recursive: true });
  mkdirSync(join(root, "node_modules"));
  symlinkSync(PLAYWRIGHT, join(root, "node_modules/playwright-core"));
  writeFileSync(join(root, "app.ts"), APP);
  writeFileSync(join(root, "app.html"), PAGE);
  writeFileSync(join(glossary, "captures.ts"), CAPTURES.replaceAll("PORT", String(port)));
  writeFileSync(join(glossary, "entries.ts"), ENTRIES);
  return {
    root,
    port,
    media: join(glossary, "site/media"),
    edit(path, from, to) {
      const text = readFileSync(join(root, path), "utf8");
      if (text.search(typeof from === "string" ? RegExp.escape(from) : from) < 0)
        throw new Error(`${path} doesn't contain ${from}`);
      writeFileSync(join(root, path), text.replace(from, to));
    },
    async build() {
      const child = Bun.spawn(["bun", join(glossary, "build.ts")], {
        cwd: root,
        stdout: "pipe",
        stderr: "pipe",
      });
      const [output, errors, status] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      return { status, output: output + errors };
    },
    async refresh(...args) {
      const child = Bun.spawn(["bun", join(glossary, "refresh.ts"), ...args], {
        cwd: root,
        stdout: "pipe",
        stderr: "pipe",
      });
      const [output, errors, status] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      // Captures finish in any order.
      const lines = output.split("\n").filter((line) => line && !line.startsWith("Compare them in "));
      return { status, output: [...lines.sort(), ""].join("\n").replace(/^\n$/, "") + errors };
    },
  };
}
