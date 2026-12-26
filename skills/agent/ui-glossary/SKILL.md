---
name: ui-glossary
description: Use when creating, extending, or refreshing a visual glossary of a web, desktop, or mobile application's interface, including naming its parts, states, motions, or effects with stable codes that people and agents can use in change requests, photographing or recording an example of each, regenerating those pictures and clips after the interface changes, and checking a glossary for outdated media.
author: alexgorbatchev
metadata:
  created_on: 2026-12-23 14:10
  last_modified: 2026-12-26 08:35
  status: current
---

The glossary gives the owner and agents the same words for what is on screen, so that “make P03 denser” is a complete request. It has three parts: entries people read, captures that photograph each entry from the running application, and a page that shows both. Its value depends on every picture coming from the real interface and every code keeping its meaning.

Run only the parts the request needs: refreshing or adding one entry does not reopen the rest of the inventory.

## Create a glossary

1. Inspect how the application starts, which screens and states it has, and whether it already has a style guide or component catalog. Link to an existing catalog; a glossary covers what users see and name, not component APIs.
2. Take the inventory under **Choose entries**. Settle names and scope yourself and report them. Ask only when the application has conflicting names in use.
3. Run `bun scripts/install.ts <project>/glossary` from this skill's directory, or name the location the project's layout calls for. The copy works without this skill. Set `root` in `captures.ts` if the directory is not directly under the project root. Exclude the files listed in `glossary/tool.json` and the generated `glossary/site/glossary.js` and `glossary/site/theme.js` bundles from the project's formatter and linter, because an update stops at tool files that were edited.
4. Read [captures](references/captures.md) before writing `captures.ts`, choosing dependencies, or capturing anything that is not a web page, such as a GPUI desktop or mobile application.
5. Write `entries.ts` and `captures.ts`, replacing the example entry. Title the page in title case: “<Application> Glossary”. Keep the template's layout and type; it is a finished design. When the application has its own visual identity, change only the colors and the title font in `site/theme.css`, and give both themes a value. If the application has a natural place for the page, build it there with the application's own components and keep `entries.ts`, the captures, and the refresh command.
6. Run `bun glossary/refresh.ts`, then follow **Review and deliver**.
7. Expose the refresh, page build, and offline check as project tasks, such as `just glossary`, `just glossary-build`, and `just glossary-check`, and add the offline check to the project's normal checks. Link to the page from the application's help or settings when it has one. Serve `glossary/site/` like the project's other static files; its modules need HTTP and don't load from `file://`.
8. When the project has a `devhost.toml`, or `devhost` is installed and the project has no other way to serve the page, load the `devhost` skill and add the glossary as its own service: static serving of `glossary/site`, with its own `host`. A native application may need a new manifest that holds only this service. Apply the manifest, then open the page at the address devhost reports.
9. Add this rule to the project's agent instructions, creating the file if there is none, with the project's own paths and commands:

   > Codes such as `P03` refer to entries in `glossary/entries.ts`; `glossary/captures.ts` names their source. In the same commit as an interface change, run `just glossary CODE...` for the changed parts, look at the new pictures and correct the text. Give a new part an entry and a capture. For a removed part, delete its entry, capture and media, and add its code to `retired`. Never renumber or reuse a code.

## Choose entries

- Include what someone might ask to change and would struggle to name: regions, recurring controls, distinct states (empty, loading, error, selected), and motions. Leave out ordinary controls that need no explanation, and variants that differ only in content.
- Walk the running application from its normal entry point to find them; source file names alone miss states and invent parts nobody sees.
- Name what the user sees, in the words the interface already uses. Never use a component name, and never give two entries names that could be confused.
- Group by what a person would look for. A code is the group's letter and two digits. Codes are permanent: rename an entry freely, but never renumber it. When a part is removed, delete its entry, capture, and media, and add its code to `retired`.
- Describe how to recognize the part and when it appears, in one or two sentences.
- List one to three adjustments: the properties a request would most likely change. Say what is true now and a real alternative, such as “Every bar now; it could be every four.” Leave out wording and color unless they carry the part's meaning. Avoid exact values that the picture doesn't show, since no check notices when they change.
- Put synonyms and wrong names people might search for in `keywords`.
- Use `note` when the example differs from normal use, such as a slowed, enlarged, or isolated clip.
- Record a clip only when movement is the subject. Otherwise use a still.

## Refresh after a change

1. Run `bun glossary/refresh.ts --offline`. It names the entries whose code changed since their picture, with the command that photographs them again, and flags when `site/glossary.js` or `site/theme.js` needs `bun glossary/build.ts`. Add codes it can't know about, because `source` names the owning code and not every dependency. Leave out the codes when shared styles, fonts, or layout changed.
2. Compare old, new, and difference in `glossary/changes/index.html`, which each run writes for whatever changed, and read the text beside them. Files that look the same are kept. Treat an unexpected `changed` as a possible regression in the application, and investigate it before accepting the new picture.
3. When only the code changed and the application can't be photographed here, look at the change, and use `--accept CODE...` if the picture still shows the part as it is. Otherwise photograph it on a machine that can.
4. When a capture fails because the interface moved on, repair the capture or retire the entry. Never delete a capture only to make the run pass.
5. Correct descriptions and adjustments that the change made untrue; no check can detect those. If you edit `entries.ts` without running a refresh, run `bun glossary/build.ts` to update `site/glossary.js`.

Commit `glossary/seen.json`, `glossary/screens.ts`, `glossary/site/glossary.js`, and `glossary/site/theme.js` with the media. The first remembers the code behind each picture, the second where the parts are on each screen, and the bundles serve the static page.

`--check` compares with the running application without writing. Run it where rendering matches the machine that made the media: another operating system or browser version draws text differently and reports every picture as changed. `--offline` is safe anywhere.

## Update the tool

Run `bun scripts/install.ts <project>/glossary` from this skill's directory. It replaces the tool's own files, rebuilds the page bundles, and never replaces entries, captures, colors, or media. When it stops at a file edited in the project, move that difference into `captures.ts`, `site/theme.css`, or this skill's template if every project needs it, then repeat with `--force`. Afterwards run a full refresh, and review what it calls `changed`.

## Review and deliver

1. Open every new or changed picture, and the first, middle, and last frame of every clip. Each must show the named part, recognizably, in a believable state, without a stray cursor, loading placeholder, error, or private data. Read the entry beside its picture as well: position, wording, and order must agree. Correct the capture or the text and repeat until they do. Then look at each full screen once. Every visible region, control, and status text must belong to an entry, be named in one, or be on your list of parts left out.
2. Open the page in light and dark themes at a phone and a desktop width. Search for a keyword, follow a `#CODE` link, copy a reference, enlarge a picture, choose a part on the Screens tab, and play and pause a clip. The project's UI acceptance requirements apply as well.
3. Run `bun glossary/refresh.ts --offline`, then a second refresh of the new entries. The second run must report `same`; if it does not, the capture is not repeatable and will cause false alarms.
4. Report the entries added, changed, or retired with their codes, a working link to the page (the devhost address when there is one, never a guessed one), and any part of the interface left out and why.
