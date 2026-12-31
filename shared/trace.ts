/**
 * Opt-in tracing for the rename pipeline. It is silent unless CHAT_TITLE_TRACE is set, so a normal
 * run logs nothing and the plugin's usual output stays clean. Every entry carries the same prefix,
 * so `paseo plugin logs chat-title` shows the whole path in order and the last entry before a
 * failure names the step that threw.
 *
 * Turn it on with `CHAT_TITLE_TRACE=1` in the plugin's environment, or call `enabled(true)` from a
 * test that runs the pipeline in-process.
 */
let forced: boolean | undefined = true; // DIAGNOSTIC BUILD: on by default so the client emits.

/** Where a trace line also goes, so a client trace can reach the host's log. */
let sink: ((line: string) => void) | undefined;

/** Install (or clear) the second destination for trace lines. */
export function traceSink(install: ((line: string) => void) | undefined): void {
  sink = install;
}

/** Force tracing on (or off) for an in-process run, without touching the environment. */
export function tracing(force?: boolean): boolean {
  if (force !== undefined) forced = force;
  return forced ?? (process.env.CHAT_TITLE_TRACE === "1" || process.env.CHAT_TITLE_TRACE === "true");
}

function detail(value: unknown): string {
  if (value === undefined) return "";
  try {
    const text = JSON.stringify(value, (_key, entry: unknown) => {
      if (typeof entry === "string" && entry.length > 160) return `${entry.slice(0, 160)}…`;
      return entry;
    });
    return text === undefined ? "" : ` ${text}`;
  } catch {
    return " [unserializable]";
  }
}

/** A failure as one line: the name, the message, and the first frame outside this file. */
export function why(error: unknown): string {
  if (!(error instanceof Error)) return `non-Error value: ${typeof error} ${detail(error)}`.trim();
  const frame = (error.stack ?? "").split("\n").find((line) => /^\s+at /.test(line) && !line.includes("trace.")) ?? "";
  return `${error.name}: ${error.message}${frame ? ` <-${frame.trim()}` : ""}`;
}

/** One line in the trace. `step` reads as an event: enter, exit, throw, skip, decide. */
export function trace(scope: string, step: string, info?: unknown): void {
  if (!tracing()) return;
  const line = `[chat-title:trace] ${scope} · ${step}${detail(info)}`;
  console.error(line);
  try { sink?.(line); } catch { /* A trace must never change the behaviour it observes. */ }
}

/** Runs one awaited step and traces its start, its end and its failure. The failing step is the last start without an end. */
export async function step<T>(scope: string, name: string, run: () => Promise<T>, info?: unknown): Promise<T> {
  if (!tracing()) return run();
  const at = Date.now();
  trace(scope, `enter ${name}`, info);
  try {
    const value = await run();
    trace(scope, `exit ${name}`, { ms: Date.now() - at, value: short(value) });
    return value;
  } catch (error) {
    trace(scope, `throw ${name}`, { ms: Date.now() - at, error: why(error) });
    throw error;
  }
}

/** A value small enough to read in one log line. */
export function short(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return `[${value.length}]`;
  const keys = Object.keys(value as Record<string, unknown>);
  const summary: Record<string, unknown> = {};
  for (const key of keys.slice(0, 8)) {
    const entry = (value as Record<string, unknown>)[key];
    summary[key] = entry === null || typeof entry !== "object" ? entry : Array.isArray(entry) ? `[${entry.length}]` : "{…}";
  }
  return summary;
}

/**
 * The hook the instrumented function bodies call. It lives on `globalThis` so an instrumented file
 * needs no import: a call through it cannot create a module cycle, and when tracing is off it is a
 * single optional call that does nothing.
 */
(globalThis as unknown as { __chatTitleTrace?: (scope: string, step: string) => void }).__chatTitleTrace = (scope, step) => {
  trace("fn", `${step} ${scope}`);
};
