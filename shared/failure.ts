/**
 * One plain sentence for a value a promise was rejected with, or for anything else that arrives
 * unknown. `String(value)` answers a JavaScript placeholder ("undefined", "null", "[object Object]")
 * for the values that carry no message, and a schema error answers its whole issue JSON, so this
 * keeps the cause a person can act on and names the operation when there is no cause to show.
 */

/** Text that names nothing, so it must never reach a person as the explanation. */
const PLACEHOLDER = /^(?:undefined|null|nan|\[object [a-z]*\])$/i;

const CAUSE_KEYS = ["message", "error", "detail", "reason"] as const;

interface Issue { message?: unknown; path?: unknown }

function issuesOf(value: object): Issue[] | undefined {
  const issues = (value as { issues?: unknown }).issues;
  return Array.isArray(issues) ? (issues as Issue[]) : undefined;
}

/** A schema error carries its detail as an issue list, so the useful part is the field, not the JSON. */
function schemaSummary(issues: Issue[]): string {
  const path = [...new Set(issues.flatMap((issue) => Array.isArray(issue?.path) ? issue.path.map(String) : []))];
  return `The host sent a reply this plugin could not read${path.length ? ` (${path.join(", ")})` : ""}.`;
}

function summaryOf(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (value === null || typeof value !== "object") return undefined;
  const issues = issuesOf(value);
  if (issues) return schemaSummary(issues);
  for (const key of CAUSE_KEYS) {
    const found = (value as Record<string, unknown>)[key];
    if (typeof found === "string" && found.trim()) return found;
  }
  return undefined;
}

/**
 * The cause of a rejection as one sentence, or `fallback` when the value carries no cause worth
 * showing. It never returns a placeholder, a stack trace, or a serialized object.
 */
export function failureText(value: unknown, fallback: string): string {
  const text = summaryOf(value)?.trim();
  return text && !PLACEHOLDER.test(text) ? text : fallback;
}
