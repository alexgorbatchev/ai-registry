# Project config and state

## Where state lives

The implementation run keeps its records in the redesign run's state directory, `<state>`: `<app-root>/.ux-flow-redesign/`, committed to the project (in a public project whose commits must not carry tracker identity, the machine-local copy the redesign run used instead). `<local>` is the machine-local directory for screenshots and other bulky evidence, never committed.

| Record | Path |
| --- | --- |
| Project config | `<state>/implementation/config.json` |
| Slice plan, epic body, slice record | `<state>/implementation/slices-plan.json`, `epic.md`, `slices.json` |
| Run log: waves, measurements, deploys, reviews | `<state>/implementation/run.md` |
| Blind and chrome reviews | `<state>/implementation/reviews/wave-<n>[-chrome].{manifest,review}.json` |
| Unit checkpoints | `<local>/units/impl-<ticket>.json` |
| Screenshots | `<local>/shots/impl-<ticket>/`, `<local>/shots/wave-<n>-chrome/` |

Unit checkpoints stay machine-local so a unit's writes never dirty a checkout; durable state lives on tickets and in the run log. Commit the other records with each wave's log entry and whenever `slices.json` changes, from a worktree, never the main checkout. Give units absolute paths.

## The config

Store project facts only (paths, commands, hosts, deploy recipe); keep rules, lane counts and preferences out, placing project-wide rules in the repository instruction files every unit reads. Start from [the example](../assets/config.example.json); field types, optionality and public-project omissions (`repository.webUrl`, `repository.commitSuffix`) are documented in [config.ts](../scripts/lib/config.ts). Validate with `bun <skill>/scripts/render-brief.ts --config <config> --check`.

- `checks.final` should run the tests affected by the unit's whole change against its base (such as `just test-affected`), not the full suite.
- Strings may use `{unit}` (the unit key) and `{ticket}` (left as `<ticket>` for the unit to fill).

## The slice plan

`slices-plan.json` drives [file-slices.ts](../scripts/file-slices.ts); its schema (`epic`, `priority`, `flows`, `blockers`, `suites`) is documented in [slices.ts](../scripts/lib/slices.ts). Write `epic.md` from [the queue mandate](../assets/queue-mandate.md). Each slice automatically waits for the previous slice of its flow, so `blockers` lists only cross-flow waits stated in proposal prose (other `<prefix>-<n>` slice keys, suite keys, or `#<n>` existing tickets).

A proposal is sliceable when `## Recommended priority` lists each slice as `<n>. **<Name>** <detail>` and names cross-flow seams in a paragraph starting `Seams`. When a proposal lists slices only in prose, convert it from its own prose and land that edit before filing so tickets and proposal agree.
