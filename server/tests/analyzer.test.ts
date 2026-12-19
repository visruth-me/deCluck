import { describe, expect, it } from "vitest";
import { AnalysisError, analyzeEmail, analyzePending } from "../src/analysis";
import { createMemoryStores } from "../src/stores/memory";
import { SampleEmailProvider, ingestEmails } from "../src/ingestion";
import { ScriptedLLM, now, say, seededStores } from "./helpers";

const valid = { topic: "t", summary: "s", category: "job", relevance: "high", dates: [{ label: "x", date: "2027-01-05", kind: "deadline" }], actionItems: [], entities: ["Acme"] };

async function oneEmail() {
  const stores = createMemoryStores();
  await ingestEmails(new SampleEmailProvider(now), stores.emails);
  return { stores, email: (await stores.emails.list())[0]! };
}

describe("email analysis validation", () => {
  it("accepts valid JSON and stamps model + time", async () => {
    const { email } = await oneEmail();
    const a = await analyzeEmail(email, new ScriptedLLM([say(JSON.stringify(valid))]));
    expect(a.category).toBe("job");
    expect(a.model).toBe("scripted");
  });

  it("retries once with the validation error, then succeeds", async () => {
    const { email } = await oneEmail();
    const llm = new ScriptedLLM([say(JSON.stringify({ ...valid, category: "banana" })), say(JSON.stringify(valid))]);
    const a = await analyzeEmail(email, llm);
    expect(a.category).toBe("job");
    expect(llm.requests).toHaveLength(2);
    expect(JSON.stringify(llm.requests[1]!.messages.at(-1))).toContain("category");
  });

  it("rejects malformed dates and non-JSON after the retry", async () => {
    const { email } = await oneEmail();
    const badDate = say(JSON.stringify({ ...valid, dates: [{ label: "x", date: "next Friday", kind: "deadline" }] }));
    await expect(analyzeEmail(email, new ScriptedLLM([badDate, badDate]))).rejects.toBeInstanceOf(AnalysisError);
    await expect(analyzeEmail(email, new ScriptedLLM([say("not json"), say("still not json")]))).rejects.toBeInstanceOf(AnalysisError);
  });

  it("analyzePending isolates failures: one bad email does not block the rest", async () => {
    const { stores } = await oneEmail();
    const total = (await stores.emails.list()).length;
    const script = [say("garbage"), say("garbage"), ...Array.from({ length: total }, () => say(JSON.stringify(valid)))];
    const res = await analyzePending(stores.emails, new ScriptedLLM(script), { concurrency: 1 });
    expect(res.failed).toHaveLength(1);
    expect(res.analyzed).toBe(total - 1);
  });

  it("the mock analysis of every sample email passes the same validation", async () => {
    const stores = await seededStores();
    const all = await stores.emails.list();
    expect(all.length).toBeGreaterThanOrEqual(30);
    expect(all.every((e) => e.analysis)).toBe(true);
  });
});
