import type { PluginAgentCommandContext, PluginClientContext } from "@getpaseo/plugin/client";
import { retitleChat, titleJobStatus } from "../shared/rpc";
import { failureText } from "../shared/failure";
import { trace, why } from "../shared/trace";
import type { RetitleResult } from "../shared/types";
import { observeJob } from "./jobs";

export const TITLES_SCREEN = "titles";
export const TITLES_SETTINGS = "titles";

/**
 * What the popover and settings screen show for one chat. `result` is the structured outcome (the popover
 * draws it; `message` is the same thing as one sentence for screen readers and the settings screen),
 * `failed` marks a run that ended in an error or partial failure, and `at` is the client clock when it ended.
 */
export interface CommandState { agentId: string; pending: boolean; message: string; result?: RetitleResult; failed?: boolean; at?: number }
const stores = new WeakMap<object, ReturnType<typeof createCommandStore>>();
function createCommandStore() {
  let state: CommandState | undefined;
  const agents = new Map<string, CommandState>();
  const listeners = new Set<() => void>();
  return {
    snapshot: () => state,
    forAgent: (id: string) => agents.get(id),
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    set(next: CommandState | undefined) { state = next; if (next) agents.set(next.agentId, next); else agents.clear(); for (const listener of listeners) listener(); },
  };
}
/** The SDK provides the same API instance to this installation's callbacks and surfaces. */
export function commandStore(paseo: object) {
  let store = stores.get(paseo);
  if (!store) { store = createCommandStore(); stores.set(paseo, store); }
  return store;
}

/** Include both target outcomes, including partial success, rather than hiding a workspace failure. */
export function describeResult(result: RetitleResult): string {
  const lead = result.status === "renamed" ? `Title updated: ${result.title ?? "untitled"}.`
    : result.status === "unchanged" ? `Title still fits: ${result.title ?? result.previous ?? "untitled"}.`
    : result.status === "failed" ? "Could not update the title." : "Title left unchanged.";
  const targets = (["chat", "workspace"] as const).flatMap((key) => {
    const outcome = result[key];
    return outcome ? [`${key === "chat" ? "Chat" : "Workspace"}: ${outcome.status}${outcome.detail ? ` (${outcome.detail})` : ""}.`] : [];
  });
  return [lead, result.reason, ...targets].filter(Boolean).join(" ");
}

/** A registration-local store. It cannot leak pending state across hosts or plugin reloads. */
export function createRenameActions(client: PluginClientContext) {
  const pending = new Set<string>();
  const store = commandStore(client.paseo);
  const lifetime = new AbortController();
  let disposed = false;
  async function rename(id: string, rpc: PluginClientContext["rpc"] = (contract, input) => client.rpc(contract, input)) {
    if (disposed) throw new Error("Chat titles is no longer active.");
    if (pending.has(id)) throw new Error("A rename of this chat is already running.");
    pending.add(id);
    store.set({ agentId: id, pending: true, message: "Writing a title from recent messages…" });
    let outcome: RetitleResult | undefined;
    try {
      const job = await observeJob<"retitle">(() => rpc(retitleChat, { agentId: id, force: true }), (input) => rpc(titleJobStatus, input), { signal: lifetime.signal, kind: "retitle", agentId: id });
      outcome = job.result;
      trace("rename", "job ended", { state: job.state, error: "error" in job ? job.error : undefined, result: job.result?.status });
      if (job.state === "failed") throw new Error(job.result ? `${describeResult(job.result)} ${job.error}` : job.error);
      const result = job.result;
      if (!disposed) store.set({ agentId: id, pending: false, message: describeResult(result), result, at: Date.now() });
      if (result.status === "failed" || result.chat?.status === "failed" || result.workspace?.status === "failed") {
        throw new Error(describeResult(result));
      }
    } catch (error) {
      trace("rename", "caught", why(error));
      // A rejection is the only thing that reaches a caller's toast, so it must carry a real sentence:
      // a value with no message would be printed there as "undefined".
      const message = failureText(error, "The rename could not start.");
      const failure = error instanceof Error && error.message.trim() === message ? error : new Error(message);
      if (!disposed) store.set({ agentId: id, pending: false, message: failure.message, failed: true, result: outcome, at: Date.now() });
      throw failure;
    } finally {
      pending.delete(id);
    }
  }
  return {
    rename,
    dispose() {
      if (disposed) return;
      disposed = true;
      lifetime.abort();
      pending.clear();
      store.set(undefined);
    },
  };
}

export type RenameActions = ReturnType<typeof createRenameActions>;

/** Share actions with the tool popover, so slash and click cannot start duplicate jobs. */
export function registerCommands(client: PluginClientContext, sharedActions?: RenameActions) {
  const actions = sharedActions ?? createRenameActions(client);
  let disposed = false;
  async function rename(context: PluginAgentCommandContext) {
    if (disposed) throw new Error("Chat titles is no longer active.");
    context.openScreen({ screenId: TITLES_SCREEN, params: { agentId: context.agent.id } });
    await actions.rename(context.agent.id, (contract, input) => context.rpc(contract, input));
  }
  const removers = [
    client.addSlashCommand({
      name: "retitle", description: "Rename this chat from its recent messages (replaces a custom title)",
      argumentHint: "", context: "agent",
      async onSubmit(context) {
        if (context.args.trim()) throw new Error("Use /retitle without arguments. Choose the model and targets in Chat titles settings.");
        await rename(context);
      },
    }),
    client.addCommandCenterItem({ id: "retitle", title: "Rename this chat from recent messages", icon: "CaseSensitive", keywords: ["retitle", "title", "rename"], context: "agent", onSelect: rename }),
    client.addCommandCenterItem({ id: "settings", title: "Chat titles settings", icon: "Settings2", keywords: ["retitle", "provider", "model"], context: "global", onSelect: ({ openSettings }) => openSettings(TITLES_SETTINGS) }),
  ];
  return () => {
    if (disposed) return;
    disposed = true;
    for (const remove of removers.reverse()) remove();
    if (!sharedActions) actions.dispose();
  };
}
