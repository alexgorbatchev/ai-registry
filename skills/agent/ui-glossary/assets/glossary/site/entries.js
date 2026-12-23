// Codes are permanent. Requests, links and media files all refer to them.
export const title = "Interface glossary";
export const intro =
  "Use a name or code to ask for changes, like “Make P01 narrower.” Each example lists what you can adjust.";
export const app = { name: "App", href: "/" };

// The part of the interface each example shows, in CSS pixels.
export const size = { width: 480, height: 288 };

// The first letter of each code selects its group.
export const groups = { P: "Parts" };

// Codes of removed entries. Never give one to something else.
export const retired = [];

export const entries = [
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

export function matches(entry, query, group = "") {
  if (!entry.code.startsWith(group)) return false;
  const { code, name, description, adjustments, keywords = "" } = entry;
  const text = normalize([code, groups[code[0]], name, description, ...adjustments.flat(), keywords].join(" "));
  return normalize(query)
    .split(/\s+/)
    .every((word) => text.includes(word));
}

function normalize(text) {
  return text.toLowerCase().replaceAll(/[#-]/g, " ").trim();
}
