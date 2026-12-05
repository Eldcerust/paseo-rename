import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { connectLive, LIVE } from "../server/live-client";
import { currentEnvironment, planRename, renameAgentWithCli, runInvocation } from "../server/cli";
import { readWindow, type TimelineSource } from "../server/messages";

const show = (error: unknown) => (error instanceof Error ? `${error.name}: ${error.message}\n${error.stack ?? ""}` : String(error));

describe.skipIf(!LIVE)("live probe: the write and read seams", () => {
  it("plans the CLI, runs it, and reads a real timeline", async () => {
    const paseo = await connectLive();
    const page = await paseo.agents.list({});
    const first = page.entries[0]?.agent;
    console.log("AGENT:", first ? `${first.id} title=${JSON.stringify(first.title)}` : "none");
    if (!first) return;

    const environment = currentEnvironment();
    const plan = planRename(environment, first.id, "Probe title only for planning");
    console.log("PLAN:", JSON.stringify(plan.candidates.map((candidate) => ({ label: candidate.label, command: candidate.command, shell: candidate.shell }))));
    console.log("NOTES:", JSON.stringify(plan.notes));

    try {
      const window = await readWindow(asTimelineSource(paseo), first.id, { messages: 10, charsPerMessage: 600 });
      console.log("WINDOW:", JSON.stringify({ found: window.found, reachedStart: window.reachedStart, sample: window.messages.slice(0, 2) }).slice(0, 500));
    } catch (error) {
      console.log("WINDOW FAILED:", show(error));
    }

    try {
      await renameAgentWithCli(environment, runInvocation, "probe-id-not-a-real-agent", "Probe title");
      console.log("CLI: unexpectedly succeeded");
    } catch (error) {
      console.log("CLI FAILED AS EXPECTED:", show(error));
    }

    const agent = paseo.agents.ref(first.id);
    console.log("SDK agents.ref keys:", Object.keys(agent).join(","));
    console.log("typeof agent.refresh:", typeof agent.refresh, "| typeof agent.timeline.refetch:", typeof agent.timeline?.refetch);
    if (first.workspaceId) {
      const workspace = paseo.workspaces.ref(first.workspaceId);
      console.log("typeof workspaces.ref().setTitle:", typeof (workspace as { setTitle?: unknown }).setTitle, "| keys:", Object.keys(workspace).join(","));
    }
    console.log("typeof providers.listModels:", typeof paseo.providers?.listModels, "| listModes:", typeof paseo.providers?.listModes);
    expect(true).toBe(true);
  }, 300_000);
});

function asTimelineSource(paseo: Awaited<ReturnType<typeof connectLive>>): TimelineSource {
  return paseo as unknown as TimelineSource;
}

void mkdtempSync(join(tmpdir(), "chat-title-probe-unused-"));
