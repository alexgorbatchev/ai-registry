import { expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { factory_shop, type IShop } from "./fixtures";

const CODE = `import { h } from "ui";

function filters(
  state,
) {
  if (state) {
    return h("div");
  }

  return null;
}

const menu = [
  { id: 1 },
];

.bar
{
  width: 1px;
}
.baz {
  width: 2px;
}
`;

async function factory_anchored(): Promise<IShop> {
  const shop = await factory_shop();
  writeFileSync(join(shop.root, "ui.js"), CODE);
  shop.edit("glossary/captures.mjs", 'P01: { source: "app.html"', 'P01: { source: "ui.js#function filters"');
  expect((await shop.refresh("P01", "M02")).status).toBe(0);
  shop.edit("glossary/captures.mjs", /M01: \{[\s\S]*?\n {4}\},/, "");
  shop.edit("glossary/site/entries.js", /\{ code: "M01".*/, "");
  expect((await shop.refresh("--offline")).output).toBe("Entries, captures, code and media agree.\n");
  return shop;
}

test("asks for a new picture only when the code of that part changed", async () => {
  const shop = await factory_anchored();
  shop.edit("ui.js", "{ id: 1 }", "{ id: 2 }");
  shop.edit("ui.js", 'import { h } from "ui"', 'import { h } from "./ui"');
  expect((await shop.refresh("--offline")).status).toBe(0);

  shop.edit("ui.js", 'h("div")', 'h("nav")');
  const stale = await shop.refresh("--offline");
  expect(stale.status).toBe(1);
  expect(stale.output).toMatch(
    /^P01: ui\.js#function filters changed since its picture\nPhotograph again with: node .*refresh\.mjs P01\n$/,
  );
  // Looking again is enough when the picture stays the same.
  expect((await shop.refresh("P01")).output).toBe("P01  same\n");
  expect((await shop.refresh("--offline")).status).toBe(0);

  shop.edit("ui.js", "return null", "return undefined");
  expect((await shop.refresh("P01", "--check")).status).toBe(0);
  expect((await shop.refresh("--offline")).status).toBe(1);
  expect((await shop.refresh("--accept")).status).toBe(2);
  expect((await shop.refresh("P01", "--accept")).status).toBe(0);
  expect((await shop.refresh("--offline")).status).toBe(0);
});

test("reports places that are gone or can't be told apart", async () => {
  const shop = await factory_anchored();
  shop.edit("ui.js", "function filters", "function facets");
  expect((await shop.refresh("--offline")).output).toBe("P01: ui.js no longer contains `function filters`\n");
  shop.edit("glossary/captures.mjs", "ui.js#function filters", "ui.js#.ba");
  expect((await shop.refresh("--offline")).output).toContain("P01: ui.js contains `.ba` 2 times");
});

test("doesn't let an entry vanish without retiring its code", async () => {
  const shop = await factory_anchored();
  shop.edit("glossary/captures.mjs", /P01: \{.*\},/, "");
  shop.edit("glossary/site/entries.js", /\{ code: "P01".*/, "");
  expect((await shop.refresh("--offline")).output).toContain("P01: disappeared. Add its code to `retired`");
  shop.edit("glossary/site/entries.js", '["P09"]', '["P09", "P01"]');
  expect((await shop.refresh("--offline")).output).toBe("P01.webp: belongs to no entry. Delete it\n");
});

test("code that every picture shares asks for a full run", async () => {
  const shop = await factory_anchored();
  shop.edit("glossary/captures.mjs", "  serve:", '  shared: "ui.js#.baz",\n  serve:');
  expect((await shop.refresh()).status).toBe(0);
  shop.edit("ui.js", "width: 1px", "width: 9px");
  expect((await shop.refresh("--offline")).status).toBe(0);
  shop.edit("ui.js", "width: 2px", "width: 3px");
  expect((await shop.refresh("--offline")).output).toMatch(
    /^all entries: ui\.js#\.baz changed since the last full run\nPhotograph again with: node .*refresh\.mjs\n$/,
  );
  await shop.refresh("P01");
  expect((await shop.refresh("--offline")).status).toBe(1);
  await shop.refresh();
  expect((await shop.refresh("--offline")).status).toBe(0);
});

test("wants a place, not only a file, when a long file holds many parts", async () => {
  const shop = await factory_shop();
  const page = readFileSync(join(shop.root, "app.html"), "utf8");
  writeFileSync(join(shop.root, "app.html"), page + "\n".repeat(250));
  shop.edit("glossary/captures.mjs", "captures: {", 'captures: {\n    P02: { source: "app.html", target: "#open" },');
  shop.edit(
    "glossary/site/entries.js",
    "export const entries = [",
    'export const entries = [\n  { code: "P02", name: "Menu button", description: "Opens the menu.", adjustments },',
  );
  const { status, output } = await shop.refresh("P01");
  expect(status).toBe(2);
  expect(output).toContain("P02 P01 M01 M02: all name the whole of app.html. Point each at its place");
});
