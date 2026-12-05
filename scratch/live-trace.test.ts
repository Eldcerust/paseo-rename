import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chatTitleSettings } from "../shared/settings";
import { tracing } from "../shared/trace";
import { connectLive, LIVE } from "../server/live-client";
import { asRetitleDaemon, createRetitler } from "../server/retitle";
import { createStateStore } from "../server/state";

tracing(true);
const open: string[] = [];
const lines: string[] = [];
(globalThis as unknown as { __chatTitleTrace?: (scope: string, step: string) => void }).__chatTitleTrace = (scope, step) => {
  if (step === "start") { open.push(scope); lines.push(`start ${scope}`); return; }
  const index = open.lastIndexOf(scope);
  if (index >= 0) open.splice(index, 1);
  lines.push(`end   ${scope}`);
};

const show = (error: unknown) => (error instanceof Error ? `${error.name}: ${error.message}\n${error.stack ?? ""}` : String(error));

describe.skipIf(!LIVE)("live probe: whole rename flow with every function traced", () => {
  it("renames a throwaway chat and reports the frames that never closed", async () => {
    const paseo = await connectLive();
    const root = mkdtempSync(join(tmpdir(), "chat-title-trace-"));
    mkdirSync(join(root, "target"), { recursive: true });
    const values = chatTitleSettings.schema.parse({ model: { provider: "pi", model: "opencode-go/deepseek-v4.1-flash" } });
    const retitler = createRetitler({ settings: async () => values, state: createStateStore(join(root, "state.json")), scratchRoot: root });

    const target = await paseo.agents.create({
      config: { provider: "pi/opencode-go/deepseek-v4.1-flash", thinkingOptionId: "low" },
      cwd: join(root, "target"),
      title: "Trace probe chat",
      prompt: "Reply with the single word: ok",
      background: true,
    } as never);
    console.log("TARGET:", target.id, "workspace:", target.workspaceId);
    try {
      const deadline = Date.now() + 180_000;
      while (Date.now() < deadline) {
        const done = await target.waitForFinish(Math.min(10_000, deadline - Date.now()));
        if (done.status === "permission") {
          await target.refresh();
          for (const request of target.pendingPermissions ?? []) {
            await target.respondToPermission({ requestId: request.id, response: { behavior: "deny", message: "Text only.", interrupt: false } });
          }
          continue;
        }
        if (done.status === "error") throw new Error(done.error ?? "seed turn failed");
        if (done.status === "idle") break;
      }
      open.length = 0; lines.length = 0;
      let outcome: unknown;
      try {
        outcome = await retitler.retitle(asRetitleDaemon(paseo), { agentId: target.id, source: "manual", force: true });
        console.log("RESULT:", JSON.stringify(outcome));
      } catch (error) {
        console.log("THREW:", show(error));
      }
      console.log("FRAMES STILL OPEN (innermost last):", JSON.stringify(open.slice(-8)));
      console.log("TRACE TAIL:\n" + lines.slice(-40).join("\n"));
      expect(outcome ?? open).toBeTruthy();
    } finally {
      await target.archive().catch(() => undefined);
      if (target.workspaceId) await paseo.workspaces.archive(target.workspaceId).catch(() => undefined);
    }
  }, 600_000);
});
