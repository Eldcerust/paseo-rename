import { describe, expect, it } from "vitest";
import { failureText } from "./failure";

const PLACEHOLDER = /\bundefined\b|\bnull\b|\[object Object\]/i;
const FALLBACK = "The host did not answer for this chat's setting.";

describe("failureText", () => {
  it("keeps the message of an error", () => {
    expect(failureText(new Error("Host offline"), FALLBACK)).toBe("Host offline");
    expect(failureText(new TypeError("x is not a function"), FALLBACK)).toBe("x is not a function");
  });
  it("keeps a rejected string, trimmed", () => {
    expect(failureText("  Socket closed  ", FALLBACK)).toBe("Socket closed");
  });
  it("finds the cause inside a value that is not an Error", () => {
    expect(failureText({ code: "handler_error", error: "Request failed: access denied" }, FALLBACK)).toBe("Request failed: access denied");
    expect(failureText({ message: "Disk full" }, FALLBACK)).toBe("Disk full");
    expect(failureText({ detail: "Workspace access denied" }, FALLBACK)).toBe("Workspace access denied");
    expect(failureText({ reason: "Turned off in the settings." }, FALLBACK)).toBe("Turned off in the settings.");
  });
  it("names the field of a reply that does not match the contract, instead of printing its JSON", () => {
    expect(failureText({ issues: [{ path: [], message: "Invalid input: expected object, received undefined" }] }, FALLBACK))
      .toBe("The host sent a reply this plugin could not read.");
    expect(failureText({ issues: [{ path: ["everyTurns"], message: "Required" }, { path: ["agentId"], message: "Required" }] }, FALLBACK))
      .toBe("The host sent a reply this plugin could not read (everyTurns, agentId).");
  });
  it.each([[undefined], [null], [0], [false], [{}], [[]], [new Error("")], [new Error("   ")], [new Error("undefined")], [new Error("null")], [new Error("[object Object]")]])(
    "names the operation when the rejection is %s",
    (value) => {
      expect(failureText(value, FALLBACK)).toBe(FALLBACK);
    },
  );
  it("never returns a JavaScript placeholder, whatever it is given", () => {
    const values: unknown[] = [undefined, null, 0, false, true, {}, [], () => undefined, Symbol("s"), 10n, NaN, new Error("undefined"), new Error("null"), new Error("[object Object]"), { code: 500 }, { error: null }, { message: "   " }];
    for (const value of values) expect(failureText(value, FALLBACK), String(typeof value)).not.toMatch(PLACEHOLDER);
  });
});
