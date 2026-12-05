/**
 * Compares the plugin's source in this repository with the copy the daemon actually runs, file by
 * file and byte by byte, ignoring the test files and the diagnostic scaffolds that are never loaded.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const repo = process.cwd();
const installed = "C:/Users/Alvin/.paseo/plugins/chat-title/289cc41f-cca8-4af6-949b-4941b156bad4/checkout";
const TARGETS = ["client", "server", "shared", "index.client.tsx", "index.server.ts", "paseo-plugin.json"];
const SKIP = /(\.test\.tsx?$|\.live\.test\.ts$|node_modules)/;

function files(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (SKIP.test(path)) continue;
    if (statSync(path).isDirectory()) out.push(...files(path));
    else if (/\.(ts|tsx|json)$/.test(name)) out.push(path);
  }
  return out;
}

const problems = [];
let compared = 0;
for (const target of TARGETS) {
  const source = join(repo, target);
  if (!statSync(source).isDirectory()) {
    try {
      const a = readFileSync(source, "utf8");
      const b = readFileSync(join(installed, target), "utf8");
      compared++;
      if (a.replace(/\r\n/g, "\n") !== b.replace(/\r\n/g, "\n")) problems.push(`${target}: differs`);
    } catch (error) {
      problems.push(`${target}: ${error.code ?? error.message}`);
    }
    continue;
  }
  for (const file of files(source)) {
    const relativePath = relative(repo, file).split("\\").join("/");
    let installedText;
    try {
      installedText = readFileSync(join(installed, relativePath), "utf8");
    } catch (error) {
      problems.push(`${relativePath}: missing in the installed copy (${error.code})`);
      continue;
    }
    compared++;
    const a = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    if (a !== installedText.replace(/\r\n/g, "\n")) problems.push(`${relativePath}: differs`);
  }
}

// A file the daemon loads but this repository no longer has means the installed copy carries dead code.
for (const target of TARGETS) {
  const root = join(installed, target);
  if (!statSync(root).isDirectory()) continue;
  for (const file of files(root)) {
    const relativePath = relative(installed, file).split("\\").join("/");
    if (files(join(repo, target)).some((own) => relative(repo, own).split("\\").join("/") === relativePath)) continue;
    problems.push(`${relativePath}: present only in the installed copy`);
  }
}

for (const problem of problems) console.log("DIFF", problem);
console.log(problems.length === 0 ? `IDENTICAL ${compared} files` : `DIFFERENT ${problems.length} of ${compared}`);
process.exit(problems.length === 0 ? 0 : 1);
