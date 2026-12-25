import { join } from "node:path";
import { factory_testDirectory } from "../../__tests__/fixtures";
import type { injectSystemSections } from "../systemInjectors";

export { factory_testDirectory, factory_testRoot } from "../../__tests__/fixtures";

export function factory_injectors() {
  const root = factory_testDirectory("injectors");
  const tool = join(root, "tool");
  const overlay = join(root, "overlay");
  const options: Omit<Parameters<typeof injectSystemSections>[0], "paths"> & { overlays: string[] } = {
    root,
    overlays: [tool, overlay],
    state: join(root, ".state"),
    stagingDir: join(root, ".staging"),
    prompts: ["one/AGENTS.md", "two/AGENTS.md"],
    settings: new Map([
      ["one/settings.json", { token: "one-secret" }],
      ["two/settings.json", { token: "one-secret" }],
    ]),
  };
  const cache = Bun.file(join(options.state, "system-injectors.json"));
  const configure = async (id: string, label: string, directory = overlay) => {
    const path = join(directory, "injectors", id + ".ts");
    await Bun.write(
      path,
      `
      let count = 0;
      export default {
        connect: ({settings}) => settings["settings.json"] ?? null,
        refresh: async ({token}, signal) => {
          signal.throwIfAborted();
          const value = await Bun.file(import.meta.dir + "/${id}.json").json();
          if (value === "failed") throw new Error(token);
          if (value === null) return null;
          return [value, ++count];
        },
        render: snapshot => {
          if (!Array.isArray(snapshot) || typeof snapshot[0] !== "string") throw new Error("invalid snapshot");
          return snapshot[0] ? "${label} " + snapshot.join(" ") : "";
        },
      };
    `,
    );
  };
  const reply = (id: string, value: unknown, directory = overlay) =>
    Bun.write(join(directory, "injectors", id + ".json"), JSON.stringify(value));
  const stage = async (text = "Base\n") => {
    for (const path of options.prompts) await Bun.write(join(options.stagingDir, path), text);
  };
  return { options, tool, overlay, cache, configure, reply, stage };
}
