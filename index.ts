#!/usr/bin/env bun
import { createProgram } from "./src/cli.ts";
import { CliError } from "./src/utils/errors.ts";

try {
  await createProgram().parseAsync(process.argv);
} catch (err) {
  if (err instanceof CliError) {
    console.error(`error: ${err.message}`);
    if (process.env.DEBUG && err.stack) {
      console.error(err.stack);
    }
  } else {
    console.error(err);
  }
  process.exit(1);
}
