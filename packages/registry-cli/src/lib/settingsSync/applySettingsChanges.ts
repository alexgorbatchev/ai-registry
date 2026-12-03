import { patch } from "@decimalturn/toml-patch";
import { applyEdits, modify } from "jsonc-parser";
import type { FormattingOptions } from "jsonc-parser";

import { setAtKeyPath } from "./keyPathUtils";
import { parseSettingsText } from "./parseSettingsText";
import type { ISettingsChange } from "./types";

const FORMATTING_OPTIONS: FormattingOptions = { tabSize: 2, insertSpaces: true, eol: "\n" };

// A single key says nothing about the file's ordering convention, so sorting is
// only inferred from two or more keys.
function isSortedByCodePoint(keys: string[]): boolean {
  return keys.length > 1 && keys.every((key, index) => index === 0 || keys[index - 1] <= key);
}

// Keeps objects whose keys are already sorted (as `jq -S` writes them) sorted;
// other objects get new keys appended.
function createInsertionIndexResolver(newKey: string | undefined): (existingKeys: string[]) => number {
  return (existingKeys) => {
    if (newKey === undefined || !isSortedByCodePoint(existingKeys)) {
      return existingKeys.length;
    }
    const insertionIndex = existingKeys.findIndex((existingKey) => existingKey > newKey);
    return insertionIndex === -1 ? existingKeys.length : insertionIndex;
  };
}

// Trailing commas in inline tables are TOML 1.1 only; keep new content readable by
// TOML 1.0 parsers even when the document already uses trailing commas in arrays.
const TOML_PATCH_OPTIONS = { trailingComma: false };

function applyTomlChanges(text: string, changes: ISettingsChange[], filePath: string): string {
  const target = parseSettingsText(text, filePath);
  for (const change of changes) {
    setAtKeyPath(target, change.keyPath, change.value);
  }
  const patched = patch(text, target, TOML_PATCH_OPTIONS);
  if (Bun.deepEquals(parseSettingsText(patched, filePath), target)) {
    return patched;
  }

  // When the entries of an array of tables reorder, toml-patch moves their headers but
  // leaves nested `[[parent.child]]` tables in place, so they attach to whichever entry
  // now precedes them. Removing the changed keys first and then adding them back writes
  // those values fresh while leaving the rest of the file as it was.
  const withoutChanged = structuredClone(target);
  for (const change of changes) {
    setAtKeyPath(withoutChanged, change.keyPath, undefined);
  }
  const rebuilt = patch(patch(text, withoutChanged, TOML_PATCH_OPTIONS), target, TOML_PATCH_OPTIONS);
  if (Bun.deepEquals(parseSettingsText(rebuilt, filePath), target)) {
    return rebuilt;
  }
  throw new Error(`Writing settings changes to ${filePath} would not produce the intended TOML values.`);
}

// Edits JSON, JSONC, or (for `.toml` files) TOML text in place, so comments, key
// order, and formatting the harness or the registry chose survive the sync.
export function applySettingsChanges(text: string, changes: ISettingsChange[], filePath: string): string {
  if (changes.length === 0) {
    return text;
  }
  if (filePath.endsWith(".toml")) {
    return applyTomlChanges(text, changes, filePath);
  }

  return changes.reduce(
    (currentText, change) =>
      applyEdits(
        currentText,
        modify(currentText, change.keyPath, change.value, {
          formattingOptions: FORMATTING_OPTIONS,
          getInsertionIndex: createInsertionIndexResolver(change.keyPath[change.keyPath.length - 1]),
        }),
      ),
    text,
  );
}
