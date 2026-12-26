import type { IAppLink, IEntry, ISize } from "./types";

// Codes are permanent. Requests, links and media files all refer to them.
export const title = "Interface Glossary";
export const intro =
  "Use a name or code to ask for changes, like “Make P01 narrower.” Each example lists what you can adjust.";
// `href` leads back to the application. Leave it out when there is nowhere to go.
export const app: IAppLink = { name: "App", href: "/" };

// The part of the interface each example shows, in CSS pixels.
export const size: ISize = { width: 480, height: 288 };

// The first letter of each code selects its group.
export const groups: Readonly<Record<string, string>> = { P: "Parts" };

// Codes of removed entries. Never give one to something else.
export const retired: readonly string[] = [];

export const entries: readonly IEntry[] = [
  {
    code: "P01",
    name: "Example part",
    description: "What it looks like and when it appears.",
    adjustments: [
      ["Width", "How much of the window it takes."],
      ["Density", "How closely its rows are packed."],
    ],
    keywords: "other words people use for it",
    // clip: true,          for an entry recorded as a moving clip
    // note: "Slowed down", for anything about the example that isn't true of the app
  },
];
