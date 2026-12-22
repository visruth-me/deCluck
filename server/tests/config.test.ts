import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";

describe("loadConfig", () => {
  it("defaults to mock mode and needs no key", () => {
    const cfg = loadConfig({});
    expect(cfg.LLM_MODE).toBe("mock");
    expect(cfg.ANALYZE_WITH_MOCK).toBe("false");
  });

  it("live mode requires an API key and a model", () => {
    expect(() => loadConfig({ LLM_MODE: "live" })).toThrow(/LLM_API_KEY and LLM_MODEL/);
    expect(() => loadConfig({ LLM_MODE: "live", LLM_API_KEY: "k" })).toThrow(/LLM_MODEL/);
    expect(loadConfig({ LLM_MODE: "live", LLM_API_KEY: "k", LLM_MODEL: "m" }).LLM_MODEL).toBe("m");
  });

  it("treats empty .env lines as unset (an empty LLM_BASE_URL must not become a broken URL)", () => {
    const cfg = loadConfig({ LLM_BASE_URL: "", LLM_API_KEY: "", LLM_MODEL: "" });
    expect(cfg.LLM_BASE_URL).toBeUndefined();
    expect(cfg.LLM_API_KEY).toBeUndefined();
  });

  it("rejects an unknown mode, including the old name", () => {
    expect(() => loadConfig({ LLM_MODE: "openai" })).toThrow();
  });
});
