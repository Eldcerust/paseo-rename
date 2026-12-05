/**
 * Adds a start and an end trace to every function body in the plugin, so one run shows the whole
 * flow and the last `start` without an `end` is the frame that stopped. The calls go through a hook
 * on `globalThis`, so no file needs an import and a module cycle cannot appear. When tracing is off
 * the calls are lazy lookups that do nothing.
 *
 *   node scripts/instrument-trace.mjs            # instrument
 *   node scripts/instrument-trace.mjs --revert   # remove what it added
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const revert = process.argv.includes("--revert");
const RANGE = ["client", "server", "shared"];
const EXTRA = ["index.client.tsx", "index.server.ts"];
const SKIP = /(\.test\.|node_modules|server[\\/]trace\.ts$|shared[\\/]trace\.ts$|server[\\/]live-client\.ts$|^scratch[\\/])/;
const MARK = "__chatTitleTrace";
const HOOK = "(globalThis as unknown as { __chatTitleTrace?: (scope: string, step: string) => void }).__chatTitleTrace";
const open = (label) => `const __trace = ${JSON.stringify(label)}; ${HOOK}?.(__trace, "start");`;
const close = `${HOOK}?.(__trace, "end");`;
const OPENED = /const __trace = "[^"]*"; \(globalThis as unknown as \{ __chatTitleTrace\?: \(scope: string, step: string\) => void \}\)\.__chatTitleTrace\?\.\(__trace, "start"\);/g;
const CLOSED = /\(globalThis as unknown as \{ __chatTitleTrace\?: \(scope: string, step: string\) => void \}\)\.__chatTitleTrace\?\.\(__trace, "end"\);/g;
// The first shape this script wrote, kept so a tree left by it can always be cleaned.
const OPENED_V1 = /const scope = "[^"]*"; \(globalThis as unknown as \{ __chatTitleTrace\?: \(scope: string, step: string\) => void \}\)\.__chatTitleTrace\?\.\(scope, "start"\); try \{/g;
const CLOSED_V1 = / \} finally \{ \(globalThis as unknown as \{ __chatTitleTrace\?: \(scope: string, step: string\) => void \}\)\.__chatTitleTrace\?\.\(scope, "end"\); \}/g;

function files() {
  const found = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (SKIP.test(path.split("\\").join("/"))) continue;
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(path)) found.push(path);
    }
  };
  for (const dir of RANGE) walk(join(root, dir));
  for (const name of EXTRA) found.push(join(root, name));
  return found;
}

function labelOf(file, fn) {
  const where = relative(root, file).split("\\").join("/");
  let name = "<anonymous>";
  if (fn.name && ts.isIdentifier(fn.name)) name = fn.name.text;
  else if (fn.parent && ts.isVariableDeclaration(fn.parent) && ts.isIdentifier(fn.parent.name)) name = fn.parent.name.text;
  else if (fn.parent && ts.isPropertyAssignment(fn.parent) && ts.isIdentifier(fn.parent.name)) name = fn.parent.name.text;
  else if (fn.parent && ts.isMethodDeclaration(fn.parent)) name = fn.parent.name.getText();
  else if (fn.parent && ts.isPropertyDeclaration(fn.parent) && ts.isIdentifier(fn.parent.name)) name = fn.parent.name.text;
  return `${where}#${name}`;
}

function editsFor(file, text) {
  const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const edits = [];
  const visit = (node) => {
    const isFn = ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isGetAccessor(node) || ts.isSetAccessor(node) || ts.isConstructorDeclaration(node);
    if (isFn && node.body && ts.isBlock(node.body)) {
      const first = node.body.statements[0];
      const startsWithSuper = first && ts.isExpressionStatement(first) && ts.isCallExpression(first.expression) && first.expression.expression.kind === ts.SyntaxKind.SuperKeyword;
      if (!startsWithSuper) {
        edits.push({ at: node.body.getStart(source) + 1, text: open(labelOf(file, node)) });
        edits.push({ at: node.body.getEnd() - 1, text: close });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return edits;
}

let touched = 0;
let functions = 0;
for (const file of files()) {
  let text = readFileSync(file, "utf8");
  if (revert) {
    if (!text.includes(MARK)) continue;
    const before = text;
    text = text.replace(OPENED, "").replace(CLOSED, "").replace(OPENED_V1, "").replace(CLOSED_V1, "");
    if (text !== before) { writeFileSync(file, text); touched++; }
    continue;
  }
  if (text.includes(MARK)) continue;
  const edits = editsFor(file, text);
  if (edits.length === 0) continue;
  // Apply from the end of the file backwards so an offset stays valid. At one offset, the closing
  // statement of an inner body goes in first, then the opening statement of the outer one.
  const ordered = edits
    .map((edit, index) => ({ ...edit, index }))
    .sort((a, b) => b.at - a.at || (b.text === close ? 1 : 0) - (a.text === close ? 1 : 0) || a.index - b.index);
  for (const edit of ordered) text = text.slice(0, edit.at) + edit.text + text.slice(edit.at);
  writeFileSync(file, text);
  touched++;
  functions += edits.length / 2;
}
console.log(`${revert ? "reverted" : "instrumented"} ${touched} files, ${functions} functions`);
