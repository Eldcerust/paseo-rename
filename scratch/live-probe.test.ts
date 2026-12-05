import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chatTitleSettings } from "../shared/settings";
import { connectLive, LIVE } from "../server/live-client";
import { createRetitler } from "../server/retitle";
import { createStateStore } from "../server/state";

const show = (error: unknown) => (error instanceof Error ? `${error.name}: ${error.message}\n${error.stack ?? ""}` : String(error));

describe.skipIf(!LIVE)("live probe", () => {
  it("resolves the catalog, then runs the sample job", async () => {
    const paseo = await connectLive();
    const root = mkdtempSync(join(tmpdir(), "chat-title-probe-"));
    const values = chatTitleSettings.schema.parse({ model: { provider: "pi", model: "opencode-go/deepseek-v4.1-flash" } });
    const retitler = createRetitler({ settings: async () => values, state: createStateStore(join(root, "state.json")), scratchRoot: root });

    try {
      const providers = await retitler.catalog(paseo).providers();
      console.log("PROVIDERS:", JSON.stringify(providers.slice(0, 6)));
    } catch (error) {
      console.log("PROVIDERS FAILED:", show(error));
      throw error;
    }

    try {
      const model = await retitler.catalog(paseo).resolve(values.model);
      console.log("MODEL:", JSON.stringify(model));
    } catch (error) {
      console.log("RESOLVE FAILED:", show(error));
      throw error;
    }

    try {
      const sample = await retitler.test(paseo);
      console.log("SAMPLE OK:", JSON.stringify(sample));
      expect(sample.title.length).toBeGreaterThan(0);
    } catch (error) {
      console.log("SAMPLE FAILED:", show(error));
      throw error;
    }
  }, 300_000);
});
