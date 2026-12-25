#!/usr/bin/env bun
import { buildCommand } from "../commands/buildCommand";
import { ENTRY_POINT_COMMAND_LINES, REFRESH_COMMAND_LINE } from "../lib/entryPointCommandLines";
import { getErrorMessage } from "../lib/getErrorMessage";
import { readCommandLine } from "../lib/readCommandLine";
import { BUILD_LOCK_HELD_ENV, runUnderBuildLock } from "../lib/runUnderBuildLock";

const args = process.argv.slice(2);
const isRefresh = args[0] === "--refresh";
const commandLine = isRefresh
  ? readCommandLine(args.slice(1), REFRESH_COMMAND_LINE)
  : readCommandLine(args, ENTRY_POINT_COMMAND_LINES["build.ts"]);

if (commandLine !== undefined) {
  if (process.env[BUILD_LOCK_HELD_ENV] === "1") {
    const scheduled = process.env.AI_REGISTRY_SCHEDULED_REFRESH === "1" && !isRefresh;
    buildCommand({
      hasAutoConfirm: commandLine.flags.yes,
      refresh: isRefresh ? commandLine.positionals : scheduled ? [] : undefined,
      scheduled,
    }).catch((error) => {
      console.error(getErrorMessage(error));
      process.exit(1);
    });
  } else {
    // Rerun this entrypoint under the checkout's build lock, so concurrent builds take turns.
    runUnderBuildLock(process.cwd(), [process.execPath, import.meta.path, ...process.argv.slice(2)]).then(
      (exitCode) => process.exit(exitCode),
      (error: unknown) => {
        console.error(getErrorMessage(error));
        process.exit(1);
      },
    );
  }
}
