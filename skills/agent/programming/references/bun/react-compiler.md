# React Compiler with Bun

Bun 1.4+ integrates the upstream Rust port of the React Compiler into its bundler—do not install Babel, `@babel/core`, or `babel-plugin-react-compiler`.

## Production bundling

Enable via `bun build ./index.html --outdir ./dist --react-compiler` or `Bun.build({ ..., reactCompiler: true })`.

- `target: "browser"` defaults to `reactCompilerOutputMode: "client"` (memo cache).
- `target: "bun"` or `"node"` defaults to `reactCompilerOutputMode: "ssr"` (omits `useMemoCache`).
- Override explicitly with `reactCompilerOutputMode: "client" | "ssr"`.

## Dev server static routing (`Bun.serve`)

`Bun.serve({ routes })` HTML routes do **not** apply `reactCompiler: true` by default. Without a plugin, components lacking manual `useMemo`/`useCallback` hit dev/prod parity bugs (e.g., `useEffect` re-run loops and referential instability).

Register a transform plugin in `bunfig.toml`:

```toml
[serve.static]
plugins = ["./src/server/reactCompilerPlugin.ts"]
env = "disable"
```

Run `Bun.build` per file with `external: ["*"]` and return `undefined` on compiler or syntax errors so Bun falls back to its default loader and keeps the dev server alive:

```ts
import type { BunPlugin } from "bun";

export const reactCompilerPlugin: BunPlugin = {
  name: "react-compiler",
  setup(build) {
    build.onLoad({ filter: /\.[jt]sx?$/, namespace: "file" }, async (args) => {
      if (args.path.includes("/node_modules/")) return undefined;
      try {
        const result = await Bun.build({
          entrypoints: [args.path],
          reactCompiler: true,
          target: "browser",
          external: ["*"],
        });
        for (const log of result.logs) console[log.level === "error" ? "error" : log.level === "warning" ? "warn" : "info"](log);
        if (!result.success || !result.outputs[0]) return undefined;
        return { contents: await result.outputs[0].text(), loader: args.path.endsWith("x") ? "tsx" : "ts" };
      } catch (error) {
        // Bun.build throws AggregateError containing BuildMessage/ResolveMessage items.
        // Returning undefined falls back to Bun's default loader so syntax errors keep the server alive.
        const items = error instanceof AggregateError ? error.errors : [error];
        for (const item of items) console.error(item);
        return undefined;
      }
    });
  },
};

export default reactCompilerPlugin;
```

## Required React Policy

Every React project must use **`@alexgorbatchev/typescript-ai-policy`** through its shared Oxfmt and Oxlint config factories; installing the dependency alone does not enable the policy. Read the [package README](https://github.com/alexgorbatchev/typescript-ai-policy#readme) and installed peer dependencies before configuring it.

```bash
bun add -D oxlint oxfmt \
  "@alexgorbatchev/typescript-ai-policy@github:alexgorbatchev/typescript-ai-policy#<sha>" \
  "ts-unused@github:alexgorbatchev/ts-unused#<sha>"
```

Find each SHA under **The owner's packages** in [Libraries and dependencies](../../SKILL.md#libraries-and-dependencies).

Record these in `package.json` `devDependencies`, commit the lockfile, and keep compatible TypeScript and `@types/bun` dependencies installed.

Create `oxlint.config.ts` and `oxfmt.config.ts`:

```ts
// oxlint.config.ts
import createOxlintConfig from "@alexgorbatchev/typescript-ai-policy/oxlint-config";
export default createOxlintConfig();

// oxfmt.config.ts
import createOxfmtConfig from "@alexgorbatchev/typescript-ai-policy/oxfmt-config";
export default createOxfmtConfig(() => ({}));
```

- Remove superseded `.oxlintrc.json` and `.oxfmtrc.json` after transferring applicable project settings through the factories.
- Consumer lint config is extension-only: do not override shared rules, replace factories with copied rules, or add lint-disable comments to bypass policy findings. Exclude only justified generated or third-party files.
- Replace the `fmt`, `fmt-check`, `lint`, and `fix` recipes from [Bun justfile](justfile.md) with the policy-backed recipes below (keeping `typecheck`, `unused`, `test`, and `check`). Run under `bun run --bun` so TypeScript config entrypoints load, do not maintain a second lint/format stack, and add `build`/`dev` recipes pointing directly at the project's build and server entrypoints:

```justfile
fmt:
    bun run --bun oxfmt --config oxfmt.config.ts .

fmt-check:
    bun run --bun oxfmt --config oxfmt.config.ts --check .

lint:
    bun run --bun oxlint --config oxlint.config.ts --deny-warnings .

fix:
    bun run --bun oxlint --config oxlint.config.ts --fix .
    bun run --bun oxfmt --config oxfmt.config.ts .

check: fmt-check lint typecheck unused test
```
