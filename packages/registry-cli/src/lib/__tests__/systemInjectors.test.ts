import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { join } from "node:path";
import { stat } from "node:fs/promises";

import { factory_injectors } from "./fixtures";
import { discoverInjectors, injectSystemSections } from "../systemInjectors";

async function inject(options: ReturnType<typeof factory_injectors>["options"]) {
  const paths = await discoverInjectors(options.overlays, options.refresh);
  return injectSystemSections({ ...options, paths });
}

afterEach(() => mock.restore());

describe("system prompt injectors", () => {
  it("uses the winning overlay, sorts sections by id and refreshes only selected sources", async () => {
    const { options, tool, overlay, cache, configure, reply, stage } = factory_injectors();
    await configure("zeta", "Tool", tool);
    await configure("alpha", "Replaced", tool);
    await configure("alpha", "Private");
    await Bun.write(join(overlay, "injectors", "helper.test.ts"), "throw Error('not an injector')");
    await reply("alpha", "first");
    await reply("zeta", "last", tool);
    await stage("Base");
    const all = await inject({ ...options, refresh: [] });
    expect(all).toEqual({
      refreshed: ["alpha", "zeta"],
      failures: [],
      suffixes: {
        "one/AGENTS.md": "\n\nPrivate first 1\n\nTool last 1\n",
        "two/AGENTS.md": "\n\nPrivate first 1\n\nTool last 1\n",
      },
    });
    expect(await Bun.file(join(options.stagingDir, "one/AGENTS.md")).text()).toBe(
      "Base\n\nPrivate first 1\n\nTool last 1\n",
    );
    expect((await stat(join(options.state, "system-injectors.json"))).mode & 0o777).toBe(0o600);
    expect(Object.values(await cache.json())).toEqual([
      ["first", 1],
      ["last", 1],
    ]);
    expect(await cache.text()).not.toContain("one-secret");

    await stage("Base\n\n");
    await reply("alpha", "<%= untouched %>");
    await reply("zeta", "changed", tool);
    const selected = await inject({ ...options, refresh: ["alpha"] });
    expect(selected.refreshed).toEqual(["alpha"]);
    expect(selected.suffixes["one/AGENTS.md"]).toBe("Private <%= untouched %> 2\n\nTool last 1\n");
    await stage("Base\n\n");
    const offline = await inject(options);
    expect(offline).toEqual({ ...selected, refreshed: [] });
  });

  it("isolates settings per harness, credentials, overlay and checkout and prunes unused snapshots", async () => {
    const { options, tool, cache, configure, reply, stage } = factory_injectors();
    await configure("local", "Items");
    await configure("local", "Other", tool);
    await reply("local", "fresh");
    options.settings.set("two/settings.json", { token: "two-secret" });
    await stage();
    const result = await inject({ ...options, refresh: [] });
    expect(result.suffixes).toEqual({ "one/AGENTS.md": "\nItems fresh 1\n", "two/AGENTS.md": "\nItems fresh 2\n" });
    options.settings.delete("one/settings.json");
    await stage();
    expect((await inject(options)).suffixes).toEqual({ "two/AGENTS.md": "\nItems fresh 2\n" });
    expect(Object.values(await cache.json())).toEqual([["fresh", 2]]);
    options.settings.set("two/settings.json", { token: "new-secret" });
    await stage();
    expect((await inject(options)).suffixes).toEqual({});
    expect(await cache.exists()).toBe(false);
    await inject({ ...options, refresh: [] });
    await stage();
    expect((await inject({ ...options, root: "/other" })).suffixes).toEqual({});
    await inject({ ...options, refresh: [] });
    await stage();
    expect((await inject({ ...options, overlays: [tool] })).suffixes).toEqual({});
    expect(await cache.exists()).toBe(false);
  });

  it("keeps a valid snapshot on transient or malformed replies and clears revoked access or a valid empty result", async () => {
    const { options, cache, configure, reply, stage } = factory_injectors();
    await configure("catalog", "Items");
    const refresh = async (value: unknown) => {
      await stage();
      await reply("catalog", value);
      return inject({ ...options, refresh: [] });
    };
    const first = await refresh("failed");
    expect(first.failures).toEqual(["catalog refresh failed. No cached section is available."]);
    expect(first.suffixes).toEqual({});
    const valid = await refresh("available");
    const stale = await refresh("failed");
    expect(stale.failures).toEqual(["catalog refresh failed. Using the last valid snapshot."]);
    expect(stale.suffixes).toEqual(valid.suffixes);
    expect((await refresh({ bad: true })).suffixes).toEqual(valid.suffixes);
    const denied = await refresh(null);
    expect(denied.failures).toEqual(["catalog access denied. Removed its cached section."]);
    expect(denied.suffixes).toEqual({});
    expect(await cache.exists()).toBe(false);
    await refresh("available");
    expect((await refresh("")).suffixes).toEqual({});
    await stage();
    expect((await inject(options)).suffixes).toEqual({});
  });

  it("ignores corrupt local data instead of appending it", async () => {
    const { options, cache, configure, reply, stage } = factory_injectors();
    const warn = spyOn(console, "warn").mockImplementation(() => undefined);
    await configure("local", "Local");
    await stage();
    await Bun.write(cache, "corrupt");
    expect((await inject(options)).suffixes).toEqual({});
    await reply("local", "valid");
    await inject({ ...options, refresh: [] });
    const [key] = Object.keys(await cache.json());
    await Bun.write(cache, JSON.stringify({ [key]: "untrusted" }));
    await stage();
    expect((await inject(options)).suffixes).toEqual({});
    expect(await cache.exists()).toBe(false);
    expect(warn.mock.calls.flat()).toContain("Discarded invalid cached section for local. Run just refresh local.");
  });

  it("rejects unknown names and incomplete injector modules", async () => {
    const { options, overlay } = factory_injectors();
    await expect(inject({ ...options, refresh: ["unknown"] })).rejects.toThrow("Unknown system injector: unknown");
    await Bun.write(join(overlay, "injectors", "broken.ts"), "export default {}");
    await expect(inject(options)).rejects.toThrow("Invalid system injector broken");
  });
});
