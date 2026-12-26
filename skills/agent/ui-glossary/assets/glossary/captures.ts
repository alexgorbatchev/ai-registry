import type { IGlossaryConfig } from "./types";

// How to photograph each entry of entries.ts. `bun refresh.ts --help` lists the commands.
const config: IGlossaryConfig = {
  url: process.env.GLOSSARY_URL ?? "http://localhost:3000",
  // Starts the application, which is stopped afterwards.
  // serve: ["bun", "run", "dev"],

  // The project. `serve` runs here and `source` paths start here.
  root: new URL("..", import.meta.url),

  // Commands that render the named scenes of a native application, for captures with `scene`.
  // scenes: { desktop: ["just", "screenshots"] },

  // Media files hold this many pixels for each pixel of `size` in entries.ts.
  scale: 2,

  // Runs once per capture, before its page opens: sign in, seed data, stub requests, fix the clock.
  // async setup(page) {},

  // Code that every picture depends on, such as the main stylesheet.
  // shared: ["src/theme.css"],

  // Whole windows with their parts marked, for the Screens tab.
  // screens: { "Main window": { path: "/", parts: ["P01"] } },

  captures: {
    P01: { source: "src/components/Example.tsx#function Example", path: "/", target: "#example" },
  },
};

export default config;
