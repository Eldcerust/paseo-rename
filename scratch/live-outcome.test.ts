import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chatTitleSettings } from "../shared/settings";
import { provisionalTitle } from "../shared/title";
import { currentEnvironment, renameAgentWithCli, runInvocation } from "../server/cli";
import { connectLive, LIVE } from "../server/live-client";
import { readFirstPrompt } from "../server/messages";
import { asRetitleDaemon, createRetitler } from "../server/retitle";
import { createStateStore, statePath } from "../server/state";

/** The chat the person was looking at when they pressed Rename now. */
const AGENT = process.env.CHAT_TITLE_AGENT ?? "8d6c05b0-3ab7-418b-a600-560551a70a22";

const settingsFile = join(homedir(), ".paseo", "plugin-settings", "chat-title", "chat-title.json");

function savedSettings() {
  const document = JSON.parse(readFileSync(settingsFile, "utf8")) as { values?: unknown };
  return chatTitleSettings.schema.parse(document.values ?? {});
}

describe.skipIf(!LIVE)("the outcome the tool button produces", () => {
  it("reproduces the broken case and requires a rename: a chat titled with its own first prompt", async () => {
    const paseo = await connectLive();
    const values = savedSettings();
    console.log("SETTINGS", JSON.stringify(values));

    // The exact state the button failed on: the chat is titled with the truncated first prompt that
    // Paseo writes, and the person presses Rename now.
    const prompt = await readFirstPrompt(paseo, AGENT);
    const provisional = provisionalTitle(prompt ?? "") ?? "Untitled chat";
    await renameAgentWithCli(currentEnvironment(), runInvocation, AGENT, provisional);
    const before = (await paseo.agents.ref(AGENT).refresh())?.agent.title ?? null;
    console.log("TITLE BEFORE", JSON.stringify(before));
    expect(before).toBe(provisional);

    const retitler = createRetitler({ settings: async () => values, state: createStateStore(statePath()) });
    let result: unknown;
    try {
      result = await retitler.retitle(asRetitleDaemon(paseo), { agentId: AGENT, source: "manual", force: true });
    } catch (error) {
      console.log("THREW", error instanceof Error ? `${error.name}: ${error.message}` : String(error));
      throw error;
    }
    const after = (await paseo.agents.ref(AGENT).refresh())?.agent.title ?? null;
    console.log("TITLE AFTER", JSON.stringify(after));
    console.log("RESULT", JSON.stringify(result));
    await paseo.close();
    expect(after).not.toBe(provisional);
    expect(result).toMatchObject({ status: "renamed" });
  }, 300_000);
});
