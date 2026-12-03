import { describe, expect, it } from "bun:test";

import { applySettingsChanges } from "../applySettingsChanges";
import { parseSettingsText } from "../parseSettingsText";

describe("applySettingsChanges", () => {
  it("edits JSONC in place and keeps comments", () => {
    const text = ["{", "  // shared theme", '  "theme": "dark",', '  "plugin": ["a"]', "}", ""].join("\n");

    const nextText = applySettingsChanges(
      text,
      [
        { keyPath: ["theme"], value: "light" },
        { keyPath: ["plugin"], value: ["a", "b"] },
      ],
      "opencode.jsonc",
    );

    expect(nextText).toBe(
      ["{", "  // shared theme", '  "theme": "light",', '  "plugin": [', '    "a",', '    "b"', "  ]", "}", ""].join(
        "\n",
      ),
    );
  });

  it("inserts new keys in code-point order when the object is already sorted", () => {
    const text = ["{", '  "$schema": "s",', '  "attribution": {},', '  "theme": "dark"', "}", ""].join("\n");

    const nextText = applySettingsChanges(text, [{ keyPath: ["model"], value: "opus" }], "settings.json");

    expect(nextText).toBe(
      ["{", '  "$schema": "s",', '  "attribution": {},', '  "model": "opus",', '  "theme": "dark"', "}", ""].join("\n"),
    );
  });

  it("appends new keys when the object is not sorted", () => {
    const text = ["{", '  "theme": "dark",', '  "attribution": {}', "}", ""].join("\n");

    const nextText = applySettingsChanges(text, [{ keyPath: ["model"], value: "opus" }], "settings.json");

    expect(nextText).toBe(["{", '  "theme": "dark",', '  "attribution": {},', '  "model": "opus"', "}", ""].join("\n"));
  });

  it("creates nested objects and removes keys", () => {
    const text = ["{", '  "theme": "dark",', '  "old": true', "}", ""].join("\n");

    const nextText = applySettingsChanges(
      text,
      [
        { keyPath: ["old"], value: undefined },
        { keyPath: ["env", "A"], value: "1" },
      ],
      "settings.json",
    );

    expect(nextText).toBe(["{", '  "theme": "dark",', '  "env": {', '    "A": "1"', "  }", "}", ""].join("\n"));
  });

  it("returns the text unchanged when there are no changes", () => {
    expect(applySettingsChanges("# keep\nmodel = 'x'\n", [], "config.toml")).toBe("# keep\nmodel = 'x'\n");
  });

  it("writes new TOML inline tables without TOML 1.1 trailing commas", () => {
    const text = ["[tui]", "status_line = [", '  "a",', "]", ""].join("\n");

    const nextText = applySettingsChanges(text, [{ keyPath: ["tui", "counts"], value: { model: 4 } }], "config.toml");

    expect(nextText).toBe(["[tui]", "status_line = [", '  "a",', "]", "counts = { model = 4 }", ""].join("\n"));
  });

  it("edits TOML in place and keeps comments", () => {
    const text = ["# shared defaults", 'model = "gpt-5"', "", "[features]", "# experimental", "goals = true", ""].join(
      "\n",
    );

    const nextText = applySettingsChanges(
      text,
      [
        { keyPath: ["model"], value: "gpt-6" },
        { keyPath: ["features", "goals"], value: undefined },
        { keyPath: ["features", "memory"], value: true },
      ],
      "config.toml",
    );

    expect(nextText).toMatchInlineSnapshot(`
      "# shared defaults
      model = "gpt-6"

      [features]
      # experimental
      memory = true
      "
    `);
  });

  it("keeps nested TOML table arrays with their entry when the entries reorder", () => {
    const text = [
      "# shared defaults",
      'model = "gpt-5"',
      "",
      "[[hooks.PreToolUse]]",
      'matcher = "^Bash$"',
      "",
      "[[hooks.PreToolUse.hooks]]",
      'command = "guard"',
      "",
      "[[hooks.PreToolUse]]",
      'matcher = "ask"',
      "",
      "[[hooks.PreToolUse.hooks]]",
      'command = "pages"',
      "",
    ].join("\n");
    const reordered = [
      { matcher: "ask", hooks: [{ command: "pages" }] },
      { matcher: "^Bash$", hooks: [{ command: "guard" }] },
      { matcher: "^Bash$", hooks: [{ command: "heredoc" }] },
    ];

    const nextText = applySettingsChanges(
      text,
      [{ keyPath: ["hooks", "PreToolUse"], value: reordered }],
      "config.toml",
    );

    expect(parseSettingsText(nextText, "config.toml")).toEqual({ model: "gpt-5", hooks: { PreToolUse: reordered } });
    expect(nextText.startsWith('# shared defaults\nmodel = "gpt-5"\n')).toBe(true);
  });
});
