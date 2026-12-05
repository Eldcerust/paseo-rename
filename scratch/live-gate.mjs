/**
 * Runs the live rename gate with the flag the suite expects, so the gate does not depend on the
 * shell's syntax for setting an environment variable.
 */
import { spawnSync } from "node:child_process";

const run = spawnSync("npx", ["vitest", "run", "scratch/live-outcome.test.ts"], {
  stdio: "inherit",
  env: { ...process.env, CHAT_TITLE_LIVE: "1" },
  shell: true,
});
process.exit(run.status ?? 1);
